"""
Dorulet Web Push Service (VAPID RFC 8292 — 100% Free, Zero External Keys Required)
- Auto-generates ECDSA P-256 VAPID keys per space and persists them in space_settings
  (or uses VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY env vars if explicitly supplied).
- Sends differentiated rich push notifications for Recuerdo (< 9.0) vs. Doru (9.0 - 10.0),
  attaching a signed HTTPS cover JPEG URL when the experience includes a photo.
- Gracefully prunes expired/revoked push subscriptions (HTTP 404 / 410).
"""

import base64
import hashlib
import hmac
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Optional

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from sqlalchemy.orm import Session

from backend.models import Experience, NotificationEvent, PushSubscription, SpaceSetting, utc_now_iso

try:
    from pywebpush import WebPushException, webpush
except ImportError:  # pragma: no cover - optional in bare local envs
    WebPushException = Exception  # type: ignore
    webpush = None

try:
    from py_vapid import Vapid
except ImportError:  # pragma: no cover
    Vapid = None  # type: ignore

logger = logging.getLogger("dorulet.push")

VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "mailto:hola@dorulet.app").strip() or "mailto:hola@dorulet.app"


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _extract_raw_private_scalar_b64url(stored_key: str) -> str:
    """
    Converts any stored VAPID private key (PKCS#8 PEM, SEC1 PEM, or raw base64url)
    into the canonical 43-character raw 32-byte base64url scalar accepted by py_vapid
    without rotating the existing public key already subscribed on users' phones.
    """
    key_str = (stored_key or "").strip().replace("\\n", "\n")
    if "BEGIN " in key_str:
        priv = serialization.load_pem_private_key(key_str.encode("utf-8"), password=None)
        raw_32 = priv.private_numbers().private_value.to_bytes(32, "big")
        return _b64url(raw_32)
    return key_str


def _build_webpush_vapid_key(stored_key: str):
    """
    Returns a py_vapid.Vapid instance (when installed) or canonical raw base64url string
    so pywebpush never trips over PEM headers inside Vapid.from_string().
    """
    raw_b64 = _extract_raw_private_scalar_b64url(stored_key)
    if Vapid is not None:
        return Vapid.from_string(private_key=raw_b64)
    return raw_b64


def _generate_vapid_keypair() -> tuple[str, str]:
    """Generates a fresh ECDSA P-256 keypair: (public_key_b64url, private_key_pem)."""
    priv = ec.generate_private_key(ec.SECP256R1())
    pub_bytes = priv.public_key().public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.UncompressedPoint,
    )
    priv_pem = priv.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("utf-8")
    return _b64url(pub_bytes), priv_pem


def get_or_create_vapid_keys(db: Session, space_id: str = "default") -> tuple[str, str]:
    """
    Returns (public_key_b64url, private_key_pem_or_b64).
    Prefers explicit env vars if provided; otherwise auto-generates once and persists in DB.
    """
    env_pub = os.getenv("VAPID_PUBLIC_KEY", "").strip()
    env_priv = os.getenv("VAPID_PRIVATE_KEY", "").strip()
    if env_pub and env_priv:
        return env_pub, env_priv

    setting = db.query(SpaceSetting).filter(SpaceSetting.space_id == space_id).first()
    if not setting:
        pub, priv = _generate_vapid_keypair()
        setting = SpaceSetting(
            space_id=space_id,
            currency="PEN",
            vapid_public_key=pub,
            vapid_private_key=priv,
            updated_at=utc_now_iso(),
        )
        db.add(setting)
        db.commit()
        db.refresh(setting)
        return setting.vapid_public_key, setting.vapid_private_key

    if not setting.vapid_public_key or not setting.vapid_private_key:
        pub, priv = _generate_vapid_keypair()
        setting.vapid_public_key = pub
        setting.vapid_private_key = priv
        setting.updated_at = utc_now_iso()
        db.commit()
        db.refresh(setting)

    return setting.vapid_public_key, setting.vapid_private_key


def sign_cover_token(exp_id: str, secret_material: str) -> str:
    """Creates a short HMAC-SHA256 token so OS notification fetchers can read the cover JPEG safely."""
    mac = hmac.new(
        secret_material.encode("utf-8"),
        f"cover:{exp_id}".encode("utf-8"),
        hashlib.sha256,
    ).digest()
    return _b64url(mac)[:22]


def verify_cover_token(exp_id: str, token: str, secret_material: str) -> bool:
    if not token or not secret_material:
        return False
    expected = sign_cover_token(exp_id, secret_material)
    return hmac.compare_digest(expected, token)


def extract_cover_photo_bytes(raw_foto: str) -> Optional[tuple[bytes, str]]:
    """
    Extracts the first photo from Experience.foto (either a single data URL or a JSON array
    of data URLs) and returns (raw_bytes, mime_type).
    """
    if not raw_foto or not raw_foto.strip():
        return None

    trimmed = raw_foto.strip()
    first = trimmed
    if trimmed.startswith("["):
        try:
            arr = json.loads(trimmed)
            if isinstance(arr, list) and arr:
                first = str(arr[0]).strip()
            else:
                return None
        except Exception:
            return None

    if not first.startswith("data:") or "," not in first:
        return None

    header, b64_data = first.split(",", 1)
    mime = "image/jpeg"
    if ";" in header:
        mime = header[5:].split(";", 1)[0] or "image/jpeg"

    try:
        return base64.b64decode(b64_data), mime
    except Exception:
        return None


def build_experience_push_payload(
    exp: Experience,
    api_base_url: str,
    secret_material: str,
) -> dict:
    """
    Builds the differentiated Rich Push Notification payload without requiring usernames:
    - Doru (9.0 - 10.0): celebratory star title + place + short reason/quote + cover photo + highlight deep-link
    - Recuerdo (< 9.0): clean warm title + place + score + cover photo + deep-link
    """
    is_doru = float(exp.puntaje or 0) >= 9.0
    score_str = f"{float(exp.puntaje):.1f}"
    place = (exp.nombre or "Nuevo lugar").strip()

    if is_doru:
        title = f"✦ ¡Nuevo Doru! ({score_str}/10)"
        extra = (exp.comentarios or "").strip() or (exp.razon_especial or "").strip()
        if extra:
            snippet = extra if len(extra) <= 72 else f"{extra[:69].rstrip()}..."
            body = f'"{place}" se convirtió en un Doru. "{snippet}"'
        else:
            body = f'"{place}" se convirtió en un nuevo Doru.'
    else:
        title = "Nuevo recuerdo en Dorulet"
        body = f'Se guardó "{place}" · {score_str}/10'

    image_url = None
    if api_base_url and extract_cover_photo_bytes(exp.foto or "") is not None:
        token = sign_cover_token(exp.id, secret_material)
        image_url = f"{api_base_url.rstrip('/')}/api/experiences/{exp.id}/cover.jpg?t={token}"

    kind = "doru" if is_doru else "recuerdo"
    has_location = bool((exp.direccion or "").strip()) or (exp.lat is not None and exp.lon is not None)
    return {
        "type": kind,
        "title": title,
        "body": body,
        "image": image_url,
        "icon": "/icon-512.png",
        "badge": "/badge-96.png",
        "tag": f"dorulet-{kind}-{exp.id}",
        "deepLink": f"/?openMemory={exp.id}&fromPush=1&kind={kind}",
        "mapDeepLink": "/?tab=analytics&fromPush=1",
        "hasLocation": has_location,
        "experienceId": exp.id,
        "score": round(float(exp.puntaje), 1),
    }


def record_notification_event(
    db: Session,
    space_id: str,
    kind: str,
    title: str,
    body: str,
    deep_link: str = "/",
    experience_id: Optional[str] = None,
    score: Optional[float] = None,
    dedup_key: str = "",
) -> Optional[NotificationEvent]:
    """Persists an event for the in-app Notification Center (max 40 newest per space)."""
    if dedup_key:
        exists = (
            db.query(NotificationEvent)
            .filter(
                NotificationEvent.space_id == space_id,
                NotificationEvent.dedup_key == dedup_key,
            )
            .first()
        )
        if exists:
            return None

    ev = NotificationEvent(
        space_id=space_id,
        kind=kind[:32],
        title=title[:180],
        body=body[:400],
        experience_id=experience_id,
        deep_link=deep_link[:180],
        score=round(float(score), 1) if score is not None else None,
        is_read=0,
        dedup_key=dedup_key[:120],
        created_at=utc_now_iso(),
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)

    # Keep table compact (latest 40 notifications per space)
    old_rows = (
        db.query(NotificationEvent.id)
        .filter(NotificationEvent.space_id == space_id)
        .order_by(NotificationEvent.id.desc())
        .offset(40)
        .all()
    )
    if old_rows:
        old_ids = [r[0] for r in old_rows]
        db.query(NotificationEvent).filter(NotificationEvent.id.in_(old_ids)).delete(
            synchronize_session=False
        )
        db.commit()
    return ev


def _dispatch_to_subscriptions(
    db: Session,
    subs: list[PushSubscription],
    payload: dict,
    vapid_private_key: str,
) -> dict:
    if webpush is None:
        return {"sent": 0, "failed": 0, "reason": "pywebpush_not_installed"}

    sent = 0
    failed = 0
    last_error: Optional[str] = None
    stale_ids: list[int] = []
    data_str = json.dumps(payload, ensure_ascii=False)

    try:
        vapid_key_arg = _build_webpush_vapid_key(vapid_private_key)
    except Exception as exc:
        logger.error("Failed to parse VAPID private key: %s", exc)
        return {"sent": 0, "failed": len(subs), "reason": "vapid_key_error", "error": str(exc)}

    for sub in subs:
        try:
            webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                },
                data=data_str,
                vapid_private_key=vapid_key_arg,
                vapid_claims={"sub": VAPID_SUBJECT},
                ttl=86400,
            )
            sent += 1
        except WebPushException as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            logger.warning("Push delivery failed (status=%s): %s", status, exc)
            failed += 1
            last_error = f"HTTP {status}" if status else str(exc)
            if status in (404, 410):
                stale_ids.append(sub.id)
        except Exception as exc:
            logger.warning("Unexpected push error: %s", exc)
            failed += 1
            last_error = str(exc)

    if stale_ids:
        db.query(PushSubscription).filter(PushSubscription.id.in_(stale_ids)).delete(
            synchronize_session=False
        )
        db.commit()

    result: dict = {"sent": sent, "failed": failed}
    if last_error:
        result["error"] = last_error
    return result


def send_experience_push_task(
    session_factory,
    space_id: str,
    exp_id: str,
    api_base_url: str,
    exclude_endpoint: Optional[str] = None,
    newly_unlocked_badges: Optional[list[dict]] = None,
) -> None:
    """
    Background task invoked after creating an experience:
    1) Logs the new Recuerdo/Doru & any newly unlocked Achievements in Notification Center
    2) Respects granular space preferences (notify_memories / notify_achievements)
    3) Dispatches Rich Web Push notifications without blocking the HTTP response.
    """
    db: Session = session_factory()
    try:
        exp = (
            db.query(Experience)
            .filter(Experience.id == exp_id, Experience.space_id == space_id)
            .first()
        )
        if not exp:
            return

        setting = db.query(SpaceSetting).filter(SpaceSetting.space_id == space_id).first()
        allow_memories = bool(getattr(setting, "notify_memories", 1)) if setting else True
        allow_achievements = bool(getattr(setting, "notify_achievements", 1)) if setting else True

        _, vapid_priv = get_or_create_vapid_keys(db, space_id)
        payload = build_experience_push_payload(exp, api_base_url, vapid_priv)

        # Always store in Notification Center so the bell icon has history even if push is off
        record_notification_event(
            db,
            space_id=space_id,
            kind=payload["type"],
            title=payload["title"],
            body=payload["body"],
            deep_link=payload["deepLink"],
            experience_id=exp.id,
            score=payload.get("score"),
            dedup_key=f"exp:{exp.id}",
        )

        # 1. Dispatch Memory / Doru push to other devices
        if allow_memories:
            subs_q = db.query(PushSubscription).filter(PushSubscription.space_id == space_id)
            if exclude_endpoint and exclude_endpoint.strip():
                subs_q = subs_q.filter(PushSubscription.endpoint != exclude_endpoint.strip())
            other_subs = subs_q.all()
            if other_subs:
                _dispatch_to_subscriptions(db, other_subs, payload, vapid_priv)

        # 2. Dispatch Achievement Unlocked notification (to all devices in space)
        if newly_unlocked_badges:
            first_badge = newly_unlocked_badges[0]
            extra_cnt = len(newly_unlocked_badges) - 1
            badge_title = (
                f"✦ Logro desbloqueado: {first_badge.get('title', 'Nueva medalla')}"
                if extra_cnt == 0
                else f"✦ ¡{len(newly_unlocked_badges)} nuevos logros desbloqueados!"
            )
            badge_body = (
                str(first_badge.get("desc", "Completaste una nueva medalla en Dorulet."))
                if extra_cnt == 0
                else f"Desbloquearon {first_badge.get('title', '')} y {extra_cnt} más en su vitrina."
            )
            record_notification_event(
                db,
                space_id=space_id,
                kind="achievement",
                title=badge_title,
                body=badge_body,
                deep_link="/?tab=wrapped&section=medals&fromPush=1",
                experience_id=exp.id,
                dedup_key=f"ach:{exp.id}:{first_badge.get('id', 'new')}",
            )

            if allow_achievements:
                all_subs = db.query(PushSubscription).filter(PushSubscription.space_id == space_id).all()
                if all_subs:
                    ach_payload = {
                        "type": "achievement",
                        "title": badge_title,
                        "body": badge_body,
                        "image": None,
                        "icon": "/icon-512.png",
                        "badge": "/badge-96.png",
                        "tag": f"dorulet-ach-{first_badge.get('id', exp.id)}",
                        "deepLink": "/?tab=wrapped&section=medals&fromPush=1",
                        "experienceId": None,
                    }
                    _dispatch_to_subscriptions(db, all_subs, ach_payload, vapid_priv)
    except Exception as exc:
        logger.warning("send_experience_push_task error: %s", exc)
    finally:
        db.close()


_ES_MONTH_NAMES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
]


def run_daily_push_triggers(
    db: Session,
    space_id: str,
    api_base_url: str,
) -> dict:
    """
    Runs once daily (e.g. 9:00 AM Peru time via GitHub Actions free cron):
      1. Wrapped Ready: Day 1 of month (previous month recap) or Dec 31 (annual recap)
      2. Nostalgia ("Un día como hoy"): Doru saved exactly 6 months or 1+ years ago today
    Uses dedup_key in notification_events so re-runs on the same day never double-notify.
    """
    peru_now = datetime.now(timezone(timedelta(hours=-5)))
    today_date = peru_now.date()
    today_iso = today_date.strftime("%Y-%m-%d")

    setting = db.query(SpaceSetting).filter(SpaceSetting.space_id == space_id).first()
    allow_wrapped = bool(getattr(setting, "notify_wrapped", 1)) if setting else True
    allow_memories = bool(getattr(setting, "notify_memories", 1)) if setting else True

    subs = db.query(PushSubscription).filter(PushSubscription.space_id == space_id).all()
    _, vapid_priv = get_or_create_vapid_keys(db, space_id)

    summary = {"space_id": space_id, "date": today_iso, "wrapped_sent": 0, "nostalgia_sent": 0}

    # --- 1. WRAPPED READY TRIGGER ---
    if today_date.month == 12 and today_date.day == 31:
        year_str = str(today_date.year)
        year_cnt = (
            db.query(Experience)
            .filter(Experience.space_id == space_id, Experience.fecha.like(f"{year_str}-%"))
            .count()
        )
        if year_cnt > 0:
            title = f"✦ Tu Dorulet Wrapped {year_str} ya está listo"
            body = f"Revive tus {year_cnt} recuerdos y tu constelación de Dorus del año en Modo Story."
            ev = record_notification_event(
                db,
                space_id=space_id,
                kind="wrapped",
                title=title,
                body=body,
                deep_link="/?openWrapped=annual&fromPush=1",
                dedup_key=f"wrapped-annual:{year_str}",
            )
            if ev and allow_wrapped and subs:
                res = _dispatch_to_subscriptions(
                    db,
                    subs,
                    {
                        "type": "wrapped",
                        "title": title,
                        "body": body,
                        "icon": "/icon-512.png",
                        "badge": "/badge-96.png",
                        "tag": f"dorulet-wrapped-{year_str}",
                        "deepLink": "/?openWrapped=annual&fromPush=1",
                    },
                    vapid_priv,
                )
                summary["wrapped_sent"] += res.get("sent", 0)

    elif today_date.day == 1:
        prev_month_date = today_date - timedelta(days=1)
        prev_ym = prev_month_date.strftime("%Y-%m")
        prev_month_name = _ES_MONTH_NAMES[prev_month_date.month - 1]
        m_cnt = (
            db.query(Experience)
            .filter(Experience.space_id == space_id, Experience.fecha.like(f"{prev_ym}-%"))
            .count()
        )
        if m_cnt > 0:
            title = f"✦ Tu Dorulet Wrapped de {prev_month_name} ya está listo"
            body = f"Guardaron {m_cnt} recuerdos en {prev_month_name}. Toca para ver tu Modo Story."
            ev = record_notification_event(
                db,
                space_id=space_id,
                kind="wrapped",
                title=title,
                body=body,
                deep_link="/?openWrapped=monthly&fromPush=1",
                dedup_key=f"wrapped-monthly:{prev_ym}",
            )
            if ev and allow_wrapped and subs:
                res = _dispatch_to_subscriptions(
                    db,
                    subs,
                    {
                        "type": "wrapped",
                        "title": title,
                        "body": body,
                        "icon": "/icon-512.png",
                        "badge": "/badge-96.png",
                        "tag": f"dorulet-wrapped-{prev_ym}",
                        "deepLink": "/?openWrapped=monthly&fromPush=1",
                    },
                    vapid_priv,
                )
                summary["wrapped_sent"] += res.get("sent", 0)

    # --- 2. NOSTALGIA ("Un día como hoy": 6 months ago or 1+ years ago Doru) ---
    dorus = (
        db.query(Experience)
        .filter(Experience.space_id == space_id, Experience.puntaje >= 9.0)
        .all()
    )
    six_mo_month = today_date.month - 6
    six_mo_year = today_date.year
    if six_mo_month <= 0:
        six_mo_month += 12
        six_mo_year -= 1

    nostalgia_match: Optional[tuple[Experience, str]] = None
    for d in dorus:
        if not d.fecha or len(d.fecha) < 10:
            continue
        try:
            y, m, day = int(d.fecha[:4]), int(d.fecha[5:7]), int(d.fecha[8:10])
        except ValueError:
            continue
        if day != today_date.day:
            continue
        if y == six_mo_year and m == six_mo_month:
            nostalgia_match = (d, "hace 6 meses")
            break
        if m == today_date.month and y < today_date.year:
            years_diff = today_date.year - y
            label = "hace 1 año" if years_diff == 1 else f"hace {years_diff} años"
            nostalgia_match = (d, label)
            break

    if nostalgia_match:
        d_exp, ago_label = nostalgia_match
        title = f"✦ Un día como hoy ({ago_label})"
        body = f'Volvieron inolvidable "{d_exp.nombre}" ({float(d_exp.puntaje):.1f}/10). Toca para revivir su carta.'
        deep_link = f"/?openMemory={d_exp.id}&fromPush=1&kind=doru"
        ev = record_notification_event(
            db,
            space_id=space_id,
            kind="nostalgia",
            title=title,
            body=body,
            deep_link=deep_link,
            experience_id=d_exp.id,
            score=float(d_exp.puntaje),
            dedup_key=f"nostalgia:{d_exp.id}:{today_iso}",
        )
        if ev and allow_memories and subs:
            img_url = None
            if api_base_url and extract_cover_photo_bytes(d_exp.foto or "") is not None:
                tok = sign_cover_token(d_exp.id, vapid_priv)
                img_url = f"{api_base_url.rstrip('/')}/api/experiences/{d_exp.id}/cover.jpg?t={tok}"
            res = _dispatch_to_subscriptions(
                db,
                subs,
                {
                    "type": "doru",
                    "title": title,
                    "body": body,
                    "image": img_url,
                    "icon": "/icon-512.png",
                    "badge": "/badge-96.png",
                    "tag": f"dorulet-nostalgia-{d_exp.id}",
                    "deepLink": deep_link,
                    "experienceId": d_exp.id,
                    "score": round(float(d_exp.puntaje), 1),
                },
                vapid_priv,
            )
            summary["nostalgia_sent"] += res.get("sent", 0)

    return summary


def send_test_push(
    db: Session,
    space_id: str,
    target_endpoint: Optional[str] = None,
) -> dict:
    subs: list[PushSubscription] = []
    if target_endpoint and target_endpoint.strip():
        subs = (
            db.query(PushSubscription)
            .filter(
                PushSubscription.space_id == space_id,
                PushSubscription.endpoint == target_endpoint.strip(),
            )
            .all()
        )
    # Fallback to all active subscriptions of the space if caller header didn't match
    if not subs:
        subs = db.query(PushSubscription).filter(PushSubscription.space_id == space_id).all()
    if not subs:
        return {"sent": 0, "failed": 0, "reason": "no_subscriptions"}

    _, vapid_priv = get_or_create_vapid_keys(db, space_id)
    payload = {
        "type": "doru",
        "title": "✦ Dorulet listo para avisarte",
        "body": "Cuando se guarde un nuevo recuerdo o Doru, te llegará una notificación aquí.",
        "image": None,
        "icon": "/icon-512.png",
        "badge": "/badge-96.png",
        "tag": "dorulet-test",
        "deepLink": "/",
    }
    return _dispatch_to_subscriptions(db, subs, payload, vapid_priv)
