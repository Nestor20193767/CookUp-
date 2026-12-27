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
from typing import Optional

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from sqlalchemy.orm import Session

from backend.models import Experience, PushSubscription, SpaceSetting, utc_now_iso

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
    return {
        "type": kind,
        "title": title,
        "body": body,
        "image": image_url,
        "icon": "/icon-512.png",
        "badge": "/badge-96.png",
        "tag": f"dorulet-{kind}-{exp.id}",
        "deepLink": f"/?highlight={exp.id}&kind={kind}",
        "experienceId": exp.id,
        "score": round(float(exp.puntaje), 1),
    }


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
) -> None:
    """Background task invoked after creating an experience; never blocks the HTTP response."""
    db: Session = session_factory()
    try:
        exp = (
            db.query(Experience)
            .filter(Experience.id == exp_id, Experience.space_id == space_id)
            .first()
        )
        if not exp:
            return

        subs_q = db.query(PushSubscription).filter(PushSubscription.space_id == space_id)
        if exclude_endpoint and exclude_endpoint.strip():
            subs_q = subs_q.filter(PushSubscription.endpoint != exclude_endpoint.strip())
        subs = subs_q.all()
        if not subs:
            return

        _, vapid_priv = get_or_create_vapid_keys(db, space_id)
        payload = build_experience_push_payload(exp, api_base_url, vapid_priv)
        _dispatch_to_subscriptions(db, subs, payload, vapid_priv)
    except Exception as exc:
        logger.warning("send_experience_push_task error: %s", exc)
    finally:
        db.close()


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
