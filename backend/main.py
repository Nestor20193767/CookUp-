"""
CookUp REST API — FastAPI Backend for Azure Container Apps + Azure SQL Database
"""

import os
import threading
import time
import uuid
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any, Optional

from fastapi import BackgroundTasks, Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import func
from sqlalchemy.orm import Session, defer, joinedload

from backend.database import Base, DB_ENGINE_KIND, SessionLocal, engine, get_db, wait_for_database_ready
from backend.geocoder import reverse_geocode, search_places
from backend.insights import (
    compute_insights_payload,
    extract_zone_display,
    pick_best_zone_display,
)
from backend.models import Category, Experience, NotificationEvent, PushSubscription, SpaceSetting, utc_now_iso
from backend.push_service import (
    extract_cover_photo_bytes,
    get_or_create_vapid_keys,
    run_daily_push_triggers,
    send_experience_push_task,
    send_test_push,
    verify_cover_token,
)
from backend.schemas import (
    AuthVerifyRequest,
    CategoryCreate,
    CategoryOut,
    CategoryUpdate,
    ExperienceCreate,
    ExperienceOut,
    ExperienceUpdate,
    NotificationItemOut,
    PushDeviceOut,
    PushPublicKeyOut,
    PushSubscribeRequest,
    PushUnsubscribeRequest,
    SpaceSettingsOut,
    SpaceSettingsUpdate,
)
from backend.seed import (
    export_db_to_excel_bytes,
    import_excel_into_db,
    initialize_clean_space,
    pick_category_icon,
    run_schema_migrations,
)
from backend.achievements import compute_achievements, compute_exigencia_profile
from backend.constants import POPULAR_ZONES

APP_ACCESS_CODE = os.getenv("APP_ACCESS_CODE", "").strip()

# Lightweight per-space in-memory TTL cache for read-heavy analytics & insights endpoints.
# Preserves Azure SQL Serverless Always Free vCore seconds and delivers ~2ms responses.
_CACHE_TTL_SECONDS = 120.0
_CACHE_LOCK = threading.Lock()
_SPACE_CACHE: dict[tuple[str, str], tuple[float, Any]] = {}


def _cache_get(space_id: str, key: str) -> Optional[Any]:
    now = time.monotonic()
    with _CACHE_LOCK:
        entry = _SPACE_CACHE.get((space_id, key))
        if not entry:
            return None
        expires_at, data = entry
        if now >= expires_at:
            _SPACE_CACHE.pop((space_id, key), None)
            return None
        return data


def _cache_set(space_id: str, key: str, data: Any, ttl: float = _CACHE_TTL_SECONDS) -> None:
    with _CACHE_LOCK:
        _SPACE_CACHE[(space_id, key)] = (time.monotonic() + ttl, data)


def _invalidate_space_cache(space_id: str) -> None:
    with _CACHE_LOCK:
        for k in [k for k in _SPACE_CACHE if k[0] == space_id]:
            _SPACE_CACHE.pop(k, None)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    wait_for_database_ready()
    Base.metadata.create_all(bind=engine)
    run_schema_migrations(engine)
    db = SessionLocal()
    try:
        initialize_clean_space(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Dorulet API",
    description="API REST para Dorulet — Donde viven los recuerdos que querrás repetir",
    version="3.0.0",
    lifespan=lifespan,
)

# Dynamic CORS: supports local dev, custom domains, and Azure Static Web Apps (prod + preview URLs)
raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173",
)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"^https://.*\.azurestaticapps\.net$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=500)


def verify_access(
    x_cookup_code: Optional[str] = Header(default=None),
    x_cookup_space: Optional[str] = Header(default=None),
) -> str:
    """
    Validates optional shared access PIN (for private couple deployment)
    and resolves tenant space_id for future multi-user scaling.
    """
    if APP_ACCESS_CODE and x_cookup_code != APP_ACCESS_CODE:
        raise HTTPException(status_code=401, detail="Código de acceso inválido o requerido.")
    space = (x_cookup_space or "default").strip()[:64] or "default"
    return space


def _serialize_experience(exp: Experience) -> ExperienceOut:
    return ExperienceOut(
        id=exp.id,
        category_id=exp.category_id,
        categoria=exp.category.name if exp.category else "Sin categoría",
        category_icon=exp.category.icon if exp.category else "✨",
        nombre=exp.nombre,
        puntaje=round(float(exp.puntaje), 1),
        fecha=exp.fecha,
        direccion=exp.direccion or "",
        lat=exp.lat,
        lon=exp.lon,
        razon_especial=exp.razon_especial or "Casual / Salida cotidiana",
        comentarios=exp.comentarios or "",
        compania=exp.compania or "En Pareja",
        quien_fue=exp.quien_fue or "",
        rango_costo=exp.rango_costo or "$$",
        monto=round(float(exp.monto), 2) if exp.monto is not None else None,
        moneda=exp.moneda or "PEN",
        volveria=exp.volveria or "¡Sin duda!",
        etiquetas=exp.etiquetas or "",
        foto=exp.foto or "",
        fecha_registro=exp.fecha_registro or "",
    )


# ==============================================================================
# HEALTH & AUTH
# ==============================================================================


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "service": "dorulet-api",
        "database": DB_ENGINE_KIND,
        "auth_required": bool(APP_ACCESS_CODE),
        "timestamp": utc_now_iso(),
    }


@app.get("/api/auth/status")
def auth_status():
    return {"auth_required": bool(APP_ACCESS_CODE)}


@app.post("/api/auth/verify")
def auth_verify(payload: AuthVerifyRequest):
    if not APP_ACCESS_CODE:
        return {"valid": True}
    if payload.code.strip() != APP_ACCESS_CODE:
        raise HTTPException(status_code=401, detail="PIN incorrecto. Inténtalo de nuevo.")
    return {"valid": True}


@app.get("/api/zones")
def list_zones():
    return [
        {"label": label, "nombre": info["nombre"], "lat": info["lat"], "lon": info["lon"]}
        for label, info in POPULAR_ZONES.items()
    ]


@app.get("/api/places/search")
def api_search_places(
    q: str = Query(..., min_length=2, max_length=120),
    lat: float = Query(default=-12.1165, ge=-90.0, le=90.0),
    lon: float = Query(default=-77.0282, ge=-180.0, le=180.0),
    _space_id: str = Depends(verify_access),
):
    return search_places(q, bias_lat=lat, bias_lon=lon, limit=6)


@app.get("/api/places/reverse")
def api_reverse_place(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
    _space_id: str = Depends(verify_access),
):
    return reverse_geocode(lat, lon)


# ==============================================================================
# SPACE SETTINGS (CURRENCY: PEN / USD)
# ==============================================================================


@app.get("/api/settings", response_model=SpaceSettingsOut)
def get_settings(
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    setting = db.query(SpaceSetting).filter(SpaceSetting.space_id == space_id).first()
    if not setting:
        setting = SpaceSetting(space_id=space_id, currency="PEN")
        db.add(setting)
        db.commit()
        db.refresh(setting)
    return SpaceSettingsOut(
        currency=setting.currency if setting.currency in ("PEN", "USD") else "PEN",
        notify_memories=bool(getattr(setting, "notify_memories", 1)),
        notify_achievements=bool(getattr(setting, "notify_achievements", 1)),
        notify_wrapped=bool(getattr(setting, "notify_wrapped", 1)),
    )


@app.patch("/api/settings", response_model=SpaceSettingsOut)
def update_settings(
    payload: SpaceSettingsUpdate,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    setting = db.query(SpaceSetting).filter(SpaceSetting.space_id == space_id).first()
    if not setting:
        setting = SpaceSetting(
            space_id=space_id,
            currency=payload.currency or "PEN",
            notify_memories=1 if payload.notify_memories is None else int(payload.notify_memories),
            notify_achievements=1 if payload.notify_achievements is None else int(payload.notify_achievements),
            notify_wrapped=1 if payload.notify_wrapped is None else int(payload.notify_wrapped),
            updated_at=utc_now_iso(),
        )
        db.add(setting)
    else:
        if payload.currency is not None:
            setting.currency = payload.currency
        if payload.notify_memories is not None:
            setting.notify_memories = int(payload.notify_memories)
        if payload.notify_achievements is not None:
            setting.notify_achievements = int(payload.notify_achievements)
        if payload.notify_wrapped is not None:
            setting.notify_wrapped = int(payload.notify_wrapped)
        setting.updated_at = utc_now_iso()
    db.commit()
    db.refresh(setting)
    return SpaceSettingsOut(
        currency=setting.currency if setting.currency in ("PEN", "USD") else "PEN",
        notify_memories=bool(getattr(setting, "notify_memories", 1)),
        notify_achievements=bool(getattr(setting, "notify_achievements", 1)),
        notify_wrapped=bool(getattr(setting, "notify_wrapped", 1)),
    )


# ==============================================================================
# CATEGORIES CRUD
# ==============================================================================


@app.get("/api/categories", response_model=list[CategoryOut])
def list_categories(
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(
            Category,
            func.count(Experience.id).label("cnt"),
            func.avg(Experience.puntaje).label("avg_score"),
        )
        .outerjoin(Experience, Experience.category_id == Category.id)
        .filter(Category.space_id == space_id)
        .group_by(Category.id, Category.space_id, Category.name, Category.icon, Category.created_at)
        .order_by(Category.id.asc())
        .all()
    )
    return [
        CategoryOut(
            id=cat.id,
            name=cat.name,
            icon=cat.icon,
            count=int(cnt or 0),
            avg_score=round(float(avg_score or 0.0), 2),
        )
        for cat, cnt, avg_score in rows
    ]


@app.post("/api/categories", response_model=CategoryOut, status_code=201)
def create_category(
    payload: CategoryCreate,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    exists = (
        db.query(Category)
        .filter(Category.space_id == space_id, func.lower(Category.name) == payload.name.lower())
        .first()
    )
    if exists:
        raise HTTPException(status_code=409, detail="Ya existe una categoría con ese nombre.")

    icon = payload.icon.strip() or pick_category_icon(payload.name)
    cat = Category(space_id=space_id, name=payload.name, icon=icon)
    db.add(cat)
    db.commit()
    db.refresh(cat)
    _invalidate_space_cache(space_id)
    return CategoryOut(id=cat.id, name=cat.name, icon=cat.icon, count=0, avg_score=0.0)


@app.patch("/api/categories/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int,
    payload: CategoryUpdate,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    cat = (
        db.query(Category)
        .filter(Category.id == category_id, Category.space_id == space_id)
        .first()
    )
    if not cat:
        raise HTTPException(status_code=404, detail="Categoría no encontrada.")

    if payload.name and payload.name.lower() != cat.name.lower():
        conflict = (
            db.query(Category)
            .filter(
                Category.space_id == space_id,
                func.lower(Category.name) == payload.name.lower(),
                Category.id != category_id,
            )
            .first()
        )
        if conflict:
            raise HTTPException(status_code=409, detail="Ya existe otra categoría con ese nombre.")
        cat.name = payload.name

    if payload.icon is not None and payload.icon.strip():
        cat.icon = payload.icon.strip()

    db.commit()
    db.refresh(cat)
    _invalidate_space_cache(space_id)

    cnt, avg_score = (
        db.query(func.count(Experience.id), func.avg(Experience.puntaje))
        .filter(Experience.category_id == cat.id)
        .first()
    )
    return CategoryOut(
        id=cat.id,
        name=cat.name,
        icon=cat.icon,
        count=int(cnt or 0),
        avg_score=round(float(avg_score or 0.0), 2),
    )


@app.delete("/api/categories/{category_id}")
def delete_category(
    category_id: int,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    total = db.query(Category).filter(Category.space_id == space_id).count()
    if total <= 1:
        raise HTTPException(status_code=400, detail="Debe existir al menos una categoría activa.")

    cat = (
        db.query(Category)
        .filter(Category.id == category_id, Category.space_id == space_id)
        .first()
    )
    if not cat:
        raise HTTPException(status_code=404, detail="Categoría no encontrada.")

    db.delete(cat)
    db.commit()
    _invalidate_space_cache(space_id)
    return {"deleted": True, "id": category_id}


# ==============================================================================
# EXPERIENCES CRUD
# ==============================================================================


@app.get("/api/experiences", response_model=list[ExperienceOut])
def list_experiences(
    category_id: Optional[int] = Query(default=None),
    min_score: float = Query(default=1.0, ge=1.0, le=10.0),
    razon_especial: Optional[str] = Query(default=None),
    compania: Optional[str] = Query(default=None),
    rango_costo: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    sort_by: str = Query(default="score_desc"),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Experience)
        .options(joinedload(Experience.category))
        .filter(Experience.space_id == space_id, Experience.puntaje >= min_score)
    )

    if category_id is not None:
        q = q.filter(Experience.category_id == category_id)
    if razon_especial and razon_especial != "Todas":
        q = q.filter(Experience.razon_especial == razon_especial)
    if compania and compania != "Todas":
        q = q.filter(Experience.compania == compania)
    if rango_costo and rango_costo != "Todos":
        q = q.filter(Experience.rango_costo == rango_costo)

    if sort_by == "date_desc":
        q = q.order_by(Experience.fecha.desc(), Experience.puntaje.desc())
    elif sort_by == "date_asc":
        q = q.order_by(Experience.fecha.asc(), Experience.puntaje.desc())
    elif sort_by == "score_asc":
        q = q.order_by(Experience.puntaje.asc(), Experience.fecha.desc())
    else:
        q = q.order_by(Experience.puntaje.desc(), Experience.fecha.desc())

    items = q.all()

    if search and search.strip():
        needle = search.strip().lower()
        items = [
            e
            for e in items
            if needle in (e.nombre or "").lower()
            or needle in (e.direccion or "").lower()
            or needle in (e.etiquetas or "").lower()
            or needle in (e.comentarios or "").lower()
            or needle in (e.razon_especial or "").lower()
            or needle in (e.quien_fue or "").lower()
        ]

    return [_serialize_experience(e) for e in items]


@app.post("/api/experiences", response_model=ExperienceOut, status_code=201)
def create_experience(
    payload: ExperienceCreate,
    request: Request,
    background_tasks: BackgroundTasks,
    x_push_endpoint: Optional[str] = Header(default=None),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    cat = (
        db.query(Category)
        .filter(Category.id == payload.category_id, Category.space_id == space_id)
        .first()
    )
    if not cat:
        raise HTTPException(status_code=404, detail="La categoría seleccionada no existe.")

    compania_val = payload.compania.strip() or "En Pareja"
    quien_fue_val = payload.quien_fue.strip() if compania_val == "Solo" else ""

    # Snapshot unlocked achievement IDs before insert to detect newly earned medals
    existing_for_badges = (
        db.query(Experience)
        .options(joinedload(Experience.category), defer(Experience.foto))
        .filter(Experience.space_id == space_id)
        .all()
    )
    prev_unlocked_ids = {b["id"] for b in compute_achievements(existing_for_badges)[0]}

    exp = Experience(
        id=f"exp-{uuid.uuid4().hex[:8]}",
        space_id=space_id,
        category_id=cat.id,
        nombre=payload.nombre,
        puntaje=payload.puntaje,
        fecha=payload.fecha,
        direccion=payload.direccion.strip(),
        lat=payload.lat,
        lon=payload.lon,
        razon_especial=payload.razon_especial.strip() or "Casual / Salida cotidiana",
        comentarios=payload.comentarios.strip(),
        compania=compania_val,
        quien_fue=quien_fue_val,
        rango_costo=payload.rango_costo.strip() or "$$",
        monto=payload.monto,
        moneda=payload.moneda,
        volveria=payload.volveria.strip() or "¡Sin duda!",
        etiquetas=payload.etiquetas.strip(),
        foto=payload.foto.strip(),
        fecha_registro=utc_now_iso(),
    )
    db.add(exp)
    db.commit()
    db.refresh(exp)
    _invalidate_space_cache(space_id)

    after_unlocked = compute_achievements([*existing_for_badges, exp])[0]
    newly_unlocked_badges = [b for b in after_unlocked if b["id"] not in prev_unlocked_ids]

    # Notify subscribed devices + persist Notification Center entries asynchronously
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or ""
    api_base_url = f"{proto}://{host}" if host else str(request.base_url).rstrip("/")
    background_tasks.add_task(
        send_experience_push_task,
        SessionLocal,
        space_id,
        exp.id,
        api_base_url,
        x_push_endpoint,
        newly_unlocked_badges,
    )

    return _serialize_experience(exp)


@app.get("/api/experiences/{exp_id}/cover.jpg")
def get_experience_cover_photo(
    exp_id: str,
    t: str = Query(..., min_length=8),
    db: Session = Depends(get_db),
):
    """
    Serves the compressed cover JPEG for Rich Push Notifications using a short
    HMAC-SHA256 signature token (so Android/iOS notification fetchers can load the image).
    """
    exp = db.query(Experience).filter(Experience.id == exp_id).first()
    if not exp:
        raise HTTPException(status_code=404, detail="Imagen no encontrada.")

    _, vapid_priv = get_or_create_vapid_keys(db, exp.space_id)
    if not verify_cover_token(exp.id, t, vapid_priv):
        raise HTTPException(status_code=403, detail="Token de imagen inválido.")

    extracted = extract_cover_photo_bytes(exp.foto or "")
    if not extracted:
        raise HTTPException(status_code=404, detail="Este recuerdo no tiene foto.")

    raw_bytes, mime = extracted
    return Response(
        content=raw_bytes,
        media_type=mime,
        headers={"Cache-Control": "public, max-age=86400"},
    )


# ==============================================================================
# WEB PUSH NOTIFICATIONS (VAPID — 100% Free, Rich Photo + Deep-Link)
# ==============================================================================


def _strip_device_tag(raw_ua: str) -> str:
    text = (raw_ua or "").strip()
    marker = " [dev:"
    idx = text.find(marker)
    return text[:idx].strip() if idx >= 0 else text


def _extract_device_tag(raw_ua: str) -> str:
    text = (raw_ua or "").strip()
    marker = "[dev:"
    idx = text.find(marker)
    if idx < 0:
        return ""
    end = text.find("]", idx)
    if end < 0:
        return ""
    return text[idx + len(marker) : end].strip()


def _format_device_label(raw_ua: str, endpoint: str) -> str:
    ua = _strip_device_tag(raw_ua).lower()
    ep = (endpoint or "").lower()
    if "iphone" in ua or "ipad" in ua or "web.push.apple.com" in ep:
        return "iPhone / iPad"
    if "android" in ua:
        return "Android"
    if "windows" in ua:
        return "PC Windows"
    if "macintosh" in ua or "mac os" in ua:
        return "Mac"
    return "Dispositivo web"


def _list_space_push_devices(
    db: Session, space_id: str, current_endpoint: Optional[str] = None
) -> list[PushDeviceOut]:
    rows = (
        db.query(PushSubscription)
        .filter(PushSubscription.space_id == space_id)
        .order_by(PushSubscription.id.desc())
        .all()
    )
    cur = (current_endpoint or "").strip()
    return [
        PushDeviceOut(
            id=r.id,
            label=_format_device_label(r.user_agent, r.endpoint),
            created_at=r.created_at or "",
            is_current=bool(cur and r.endpoint == cur),
        )
        for r in rows
    ]


@app.get("/api/push/public-key", response_model=PushPublicKeyOut)
def get_push_public_key(
    x_push_endpoint: Optional[str] = Header(default=None),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    pub, _ = get_or_create_vapid_keys(db, space_id)
    devices = _list_space_push_devices(db, space_id, current_endpoint=x_push_endpoint)
    return PushPublicKeyOut(
        public_key=pub,
        subscribed_count=len(devices),
        enabled=True,
        devices=devices,
    )


@app.post("/api/push/subscribe")
def subscribe_push(
    payload: PushSubscribeRequest,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    clean_ep = payload.endpoint.strip()
    prev_ep = (payload.previous_endpoint or "").strip()
    dev_id = (payload.device_id or "").strip()[:36]
    base_ua = _strip_device_tag(payload.user_agent)[:190]
    tagged_ua = f"{base_ua} [dev:{dev_id}]"[:250] if dev_id else base_ua[:250]

    # Remove stale rows belonging to the exact same physical device:
    # 1) Previous endpoint reported by client
    # 2) Same stable device_id tag
    # 3) Legacy untagged duplicate with identical base user_agent (cleans pre-fix phantom clones)
    all_subs = (
        db.query(PushSubscription)
        .filter(PushSubscription.space_id == space_id)
        .all()
    )
    existing = None
    for row in all_subs:
        if row.endpoint == clean_ep:
            existing = row
            continue
        row_dev = _extract_device_tag(row.user_agent)
        row_base_ua = _strip_device_tag(row.user_agent)
        is_same_prev = bool(prev_ep and row.endpoint == prev_ep)
        is_same_dev = bool(dev_id and row_dev and row_dev == dev_id)
        is_legacy_clone = bool(base_ua and not row_dev and row_base_ua == base_ua)
        if is_same_prev or is_same_dev or is_legacy_clone:
            db.delete(row)

    if existing:
        existing.p256dh = payload.p256dh.strip()
        existing.auth = payload.auth.strip()
        existing.user_agent = tagged_ua
    else:
        db.add(
            PushSubscription(
                space_id=space_id,
                endpoint=clean_ep,
                p256dh=payload.p256dh.strip(),
                auth=payload.auth.strip(),
                user_agent=tagged_ua,
                created_at=utc_now_iso(),
            )
        )
    db.commit()
    devices = _list_space_push_devices(db, space_id, current_endpoint=clean_ep)
    return {
        "subscribed": True,
        "subscribed_count": len(devices),
        "devices": [d.model_dump() for d in devices],
    }


@app.post("/api/push/unsubscribe")
def unsubscribe_push(
    payload: PushUnsubscribeRequest,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    db.query(PushSubscription).filter(
        PushSubscription.space_id == space_id,
        PushSubscription.endpoint == payload.endpoint.strip(),
    ).delete(synchronize_session=False)
    db.commit()
    devices = _list_space_push_devices(db, space_id)
    return {
        "subscribed": False,
        "subscribed_count": len(devices),
        "devices": [d.model_dump() for d in devices],
    }


@app.delete("/api/push/devices/{sub_id}")
def delete_push_device(
    sub_id: int,
    x_push_endpoint: Optional[str] = Header(default=None),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    row = (
        db.query(PushSubscription)
        .filter(PushSubscription.id == sub_id, PushSubscription.space_id == space_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Dispositivo no encontrado.")
    db.delete(row)
    db.commit()
    devices = _list_space_push_devices(db, space_id, current_endpoint=x_push_endpoint)
    return {
        "deleted": True,
        "subscribed_count": len(devices),
        "devices": [d.model_dump() for d in devices],
    }


@app.post("/api/push/test")
def test_push_notification(
    x_push_endpoint: Optional[str] = Header(default=None),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    result = send_test_push(db, space_id, target_endpoint=x_push_endpoint)
    return result


@app.post("/api/push/cron-daily")
def run_daily_cron_notifications(
    request: Request,
    x_cron_secret: Optional[str] = Header(default=None),
    x_cookup_code: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    """
    Protected daily trigger invoked by GitHub Actions cron (100% Free).
    Wakes Container App briefly, checks Wrapped Ready (day 1 / Dec 31) and
    Nostalgia ("Un día como hoy" 6m/1y+ Dorus), dispatches push & logs in Notification Center.
    """
    expected_cron = os.getenv("CRON_SECRET", "").strip()
    authorized = False
    if expected_cron and x_cron_secret == expected_cron:
        authorized = True
    elif APP_ACCESS_CODE and (x_cookup_code == APP_ACCESS_CODE or x_cron_secret == APP_ACCESS_CODE):
        authorized = True
    elif not APP_ACCESS_CODE and not expected_cron:
        authorized = True

    if not authorized:
        raise HTTPException(status_code=401, detail="No autorizado para ejecutar el cron diario.")

    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or ""
    api_base_url = f"{proto}://{host}" if host else str(request.base_url).rstrip("/")

    space_ids = [r[0] for r in db.query(SpaceSetting.space_id).distinct().all()] or ["default"]
    results = [run_daily_push_triggers(db, sid, api_base_url) for sid in space_ids]
    return {"ok": True, "spaces": results}


# ==============================================================================
# IN-APP NOTIFICATION CENTER (BELL ICON IN HEADER)
# ==============================================================================


@app.get("/api/notifications")
def list_notifications(
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(NotificationEvent)
        .filter(NotificationEvent.space_id == space_id)
        .order_by(NotificationEvent.id.desc())
        .limit(30)
        .all()
    )
    unread_count = sum(1 for r in rows if not r.is_read)
    return {
        "unread_count": unread_count,
        "items": [
            NotificationItemOut(
                id=r.id,
                kind=r.kind,
                title=r.title,
                body=r.body,
                experience_id=r.experience_id,
                deep_link=r.deep_link or "/",
                score=r.score,
                is_read=bool(r.is_read),
                created_at=r.created_at or "",
            ).model_dump()
            for r in rows
        ],
    }


@app.post("/api/notifications/read-all")
def mark_all_notifications_read(
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    db.query(NotificationEvent).filter(
        NotificationEvent.space_id == space_id,
        NotificationEvent.is_read == 0,
    ).update({NotificationEvent.is_read: 1}, synchronize_session=False)
    db.commit()
    return {"ok": True, "unread_count": 0}


@app.post("/api/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: int,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    row = (
        db.query(NotificationEvent)
        .filter(NotificationEvent.id == notif_id, NotificationEvent.space_id == space_id)
        .first()
    )
    if row and not row.is_read:
        row.is_read = 1
        db.commit()
    unread = (
        db.query(func.count(NotificationEvent.id))
        .filter(NotificationEvent.space_id == space_id, NotificationEvent.is_read == 0)
        .scalar()
        or 0
    )
    return {"ok": True, "unread_count": int(unread)}


@app.delete("/api/notifications/{notif_id}")
def delete_notification(
    notif_id: int,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    row = (
        db.query(NotificationEvent)
        .filter(NotificationEvent.id == notif_id, NotificationEvent.space_id == space_id)
        .first()
    )
    if row:
        db.delete(row)
        db.commit()
    unread = (
        db.query(func.count(NotificationEvent.id))
        .filter(NotificationEvent.space_id == space_id, NotificationEvent.is_read == 0)
        .scalar()
        or 0
    )
    return {"deleted": True, "id": notif_id, "unread_count": int(unread)}


@app.delete("/api/notifications")
def clear_all_notifications(
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    db.query(NotificationEvent).filter(NotificationEvent.space_id == space_id).delete(
        synchronize_session=False
    )
    db.commit()
    return {"cleared": True, "unread_count": 0}


@app.put("/api/experiences/{exp_id}", response_model=ExperienceOut)
def update_experience(
    exp_id: str,
    payload: ExperienceUpdate,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    exp = (
        db.query(Experience)
        .filter(Experience.id == exp_id, Experience.space_id == space_id)
        .first()
    )
    if not exp:
        raise HTTPException(status_code=404, detail="Experiencia no encontrada.")

    update_data = payload.model_dump(exclude_unset=True)
    if "category_id" in update_data and update_data["category_id"] is not None:
        cat = (
            db.query(Category)
            .filter(Category.id == update_data["category_id"], Category.space_id == space_id)
            .first()
        )
        if not cat:
            raise HTTPException(status_code=404, detail="Categoría destino no encontrada.")

    for field, value in update_data.items():
        if isinstance(value, str):
            value = value.strip()
        if field == "puntaje" and value is not None:
            value = round(float(value), 1)
        if field == "monto" and value is not None:
            value = round(float(value), 2)
        setattr(exp, field, value)

    if exp.compania != "Solo":
        exp.quien_fue = ""

    db.commit()
    db.refresh(exp)
    _invalidate_space_cache(space_id)
    return _serialize_experience(exp)


@app.delete("/api/experiences/{exp_id}")
def delete_experience(
    exp_id: str,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    exp = (
        db.query(Experience)
        .filter(Experience.id == exp_id, Experience.space_id == space_id)
        .first()
    )
    if not exp:
        raise HTTPException(status_code=404, detail="Experiencia no encontrada.")

    db.delete(exp)
    db.commit()
    _invalidate_space_cache(space_id)
    return {"deleted": True, "id": exp_id}


# ==============================================================================
# ANALYTICS & COOKUP WRAPPED RECAP
# ==============================================================================


def _extract_zone_display(raw_address: str) -> tuple[str, str]:
    return extract_zone_display(raw_address)


def _pick_best_zone_display(variants: list[str]) -> str:
    return pick_best_zone_display(variants)


@app.get("/api/insights")
def get_insights(
    range: str = Query(default="all", pattern="^(month|quarter|year|all)$"),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    cache_key = f"insights:{range}"
    cached = _cache_get(space_id, cache_key)
    if cached is not None:
        return cached

    experiences = (
        db.query(Experience)
        .options(joinedload(Experience.category), defer(Experience.foto))
        .filter(Experience.space_id == space_id)
        .all()
    )
    payload = compute_insights_payload(
        experiences,
        time_range=range,
        exigencia_fn=compute_exigencia_profile,
    )
    _cache_set(space_id, cache_key, payload)
    return payload


@app.get("/api/analytics")
def get_analytics(
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    cached = _cache_get(space_id, "analytics")
    if cached is not None:
        return cached

    experiences = (
        db.query(Experience)
        .options(joinedload(Experience.category), defer(Experience.foto))
        .filter(Experience.space_id == space_id)
        .all()
    )
    categories = db.query(Category).filter(Category.space_id == space_id).all()

    if not experiences:
        empty_res = {
            "summary": {
                "total": 0,
                "dorus_count": 0,
                "avg_score": 0.0,
                "categories_count": len(categories),
                "top_experience": None,
                "top_category": None,
                "top_reason": None,
                "latest_date": None,
                "would_return_pct": 0,
            },
            "monthly": [],
            "category_names": [c.name for c in categories],
            "reasons": [],
            "locations": [],
            "score_distribution": [],
            "company_stats": [],
            "cost_stats": [],
            "cost_scatter": [],
        }
        _cache_set(space_id, "analytics", empty_res)
        return empty_res

    total = len(experiences)
    dorus_count = sum(1 for e in experiences if float(e.puntaje or 0) >= 9.0)
    avg_score = round(sum(e.puntaje for e in experiences) / total, 2)
    top_exp = max(experiences, key=lambda e: (e.puntaje, e.fecha))

    cat_counter = defaultdict(int)
    reason_counter = defaultdict(int)
    monthly_map: dict[str, dict] = defaultdict(lambda: defaultdict(int))
    loc_scores: dict[str, list[float]] = defaultdict(list)
    loc_variants: dict[str, list[str]] = defaultdict(list)
    comp_scores: dict[str, list[float]] = defaultdict(list)
    cost_scores: dict[str, list[float]] = defaultdict(list)
    score_buckets = {f"{i}-{i+1}": 0 for i in range(1, 10)}
    would_return = 0

    for e in experiences:
        cat_name = e.category.name if e.category else "Otros"
        cat_counter[cat_name] += 1
        reason_counter[e.razon_especial or "Casual"] += 1

        if e.fecha and len(e.fecha) >= 7:
            ym = e.fecha[:7]
            monthly_map[ym][cat_name] += 1
            monthly_map[ym]["total"] += 1

        if e.direccion and e.direccion.strip():
            zone_key, zone_raw = _extract_zone_display(e.direccion)
            if zone_key:
                loc_scores[zone_key].append(e.puntaje)
                loc_variants[zone_key].append(zone_raw)

        comp_label = (
            f"Solo ({e.quien_fue})"
            if e.compania == "Solo" and e.quien_fue
            else (e.compania or "En Pareja")
        )
        comp_scores[comp_label].append(e.puntaje)
        cost_scores[e.rango_costo or "$$"].append(e.puntaje)

        bucket_idx = min(9, max(1, int(e.puntaje)))
        score_buckets[f"{bucket_idx}-{bucket_idx+1}"] += 1

        if "sin duda" in (e.volveria or "").lower():
            would_return += 1

    top_cat_name, top_cat_count = max(cat_counter.items(), key=lambda x: x[1])
    top_reason_name, top_reason_count = max(reason_counter.items(), key=lambda x: x[1])
    latest_date = max((e.fecha for e in experiences if e.fecha), default=None)

    monthly_series = []
    for ym in sorted(monthly_map.keys()):
        row = {"month": ym, "total": monthly_map[ym]["total"]}
        for c in categories:
            row[c.name] = monthly_map[ym].get(c.name, 0)
        monthly_series.append(row)

    reasons_series = [
        {"name": k, "value": v}
        for k, v in sorted(reason_counter.items(), key=lambda x: x[1], reverse=True)
    ]

    locations_series = [
        {
            "zone": _pick_best_zone_display(loc_variants[z_key]),
            "avg_score": round(sum(scores) / len(scores), 2),
            "count": len(scores),
        }
        for z_key, scores in loc_scores.items()
    ]
    locations_series.sort(key=lambda x: (x["avg_score"], x["count"]), reverse=True)

    company_series = [
        {
            "compania": comp,
            "avg_score": round(sum(scores) / len(scores), 2),
            "count": len(scores),
        }
        for comp, scores in comp_scores.items()
    ]
    company_series.sort(key=lambda x: x["avg_score"], reverse=True)

    cost_order = ["$", "$$", "$$$", "$$$$"]
    cost_series = [
        {
            "rango_costo": tier,
            "avg_score": round(sum(cost_scores[tier]) / len(cost_scores[tier]), 2) if cost_scores.get(tier) else 0,
            "count": len(cost_scores.get(tier, [])),
        }
        for tier in cost_order
        if cost_scores.get(tier)
    ]

    result = {
        "summary": {
            "total": total,
            "dorus_count": dorus_count,
            "avg_score": avg_score,
            "categories_count": len(categories),
            "top_experience": {
                "id": top_exp.id,
                "nombre": top_exp.nombre,
                "puntaje": top_exp.puntaje,
                "categoria": top_exp.category.name if top_exp.category else "",
            },
            "top_category": {"name": top_cat_name, "count": top_cat_count},
            "top_reason": {"name": top_reason_name, "count": top_reason_count},
            "latest_date": latest_date,
            "would_return_pct": round((would_return / total) * 100),
        },
        "monthly": monthly_series,
        "category_names": [c.name for c in categories],
        "reasons": reasons_series,
        "locations": locations_series[:8],
        "score_distribution": [
            {"range": k, "count": v} for k, v in score_buckets.items() if v > 0
        ],
        "company_stats": company_series,
        "cost_stats": cost_series,
    }
    _cache_set(space_id, "analytics", result)
    return result


@app.get("/api/recap")
def get_recap(
    mode: str = Query(default="monthly", pattern="^(monthly|annual)$"),
    period: Optional[str] = Query(default=None),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    experiences = (
        db.query(Experience)
        .options(joinedload(Experience.category))
        .filter(Experience.space_id == space_id)
        .all()
    )

    available_months = sorted({e.fecha[:7] for e in experiences if e.fecha and len(e.fecha) >= 7}, reverse=True)
    available_years = sorted({e.fecha[:4] for e in experiences if e.fecha and len(e.fecha) >= 4}, reverse=True)

    periods = available_months if mode == "monthly" else available_years
    if not periods:
        unlocked_all, locked_all = compute_achievements([])
        return {
            "mode": mode,
            "selected_period": None,
            "available_periods": [],
            "total": 0,
            "dorus_count": 0,
            "exigencia": compute_exigencia_profile(0, 0),
            "avg_score": 0.0,
            "categories_explored": 0,
            "top_reason": None,
            "top_zone": None,
            "top_category": None,
            "would_return_pct": 0,
            "top_categories": [],
            "spent_totals": {},
            "monthly_timeline": [],
            "golden_month": None,
            "awards": None,
            "half_year_comparison": None,
            "badges": unlocked_all,
            "locked_badges": locked_all,
            "total_badges_catalog": len(unlocked_all) + len(locked_all),
            "doru_of_period": None,
            "doru_items": [],
            "para_repetir": [],
            "top_items": [],
            "photo_memories": [],
        }

    selected = period if period in periods else periods[0]
    prefix_len = 7 if mode == "monthly" else 4
    filtered = [e for e in experiences if e.fecha and e.fecha[:prefix_len] == selected]
    # Tie-break: score DESC -> "¡Sin duda!" DESC -> has photo DESC -> date DESC
    filtered.sort(
        key=lambda e: (
            float(e.puntaje or 0),
            1 if "sin duda" in (e.volveria or "").lower() else 0,
            1 if (e.foto or "").strip() else 0,
            e.fecha or "",
        ),
        reverse=True,
    )

    total = len(filtered)
    doru_items = [e for e in filtered if float(e.puntaje or 0) >= 9.0]
    dorus_count = len(doru_items)
    exigencia = compute_exigencia_profile(total, dorus_count)
    avg_score = round(sum(e.puntaje for e in filtered) / total, 2) if total else 0.0
    cats_explored = len({e.category_id for e in filtered})

    # Top 3 Dorus from distinct categories for the actionable "Para Repetir" card
    para_repetir = []
    seen_rep_cats = set()
    for d in (doru_items if doru_items else filtered):
        if d.category_id not in seen_rep_cats:
            seen_rep_cats.add(d.category_id)
            para_repetir.append(d)
        if len(para_repetir) >= 3:
            break

    doru_of_period = doru_items[0] if doru_items else (filtered[0] if filtered else None)

    reason_counts = defaultdict(int)
    zone_counts: dict[str, int] = defaultdict(int)
    zone_variants: dict[str, list[str]] = defaultdict(list)
    zone_scores: dict[str, list[float]] = defaultdict(list)
    cat_counts = defaultdict(int)
    cat_icons: dict[str, str] = {}
    spent_totals: dict[str, float] = defaultdict(float)
    would_return_count = 0

    month_buckets: dict[int, list[Experience]] = defaultdict(list)
    h1_scores: list[float] = []
    h2_scores: list[float] = []

    for e in filtered:
        reason_counts[e.razon_especial or "Casual"] += 1
        c_name = e.category.name if e.category else "Otros"
        cat_counts[c_name] += 1
        if c_name not in cat_icons:
            cat_icons[c_name] = e.category.icon if e.category else "sparkles"
        if "sin duda" in (e.volveria or "").lower():
            would_return_count += 1
        if e.direccion and e.direccion.strip():
            z_key, z_raw = _extract_zone_display(e.direccion)
            if z_key:
                zone_counts[z_key] += 1
                zone_variants[z_key].append(z_raw)
                zone_scores[z_key].append(float(e.puntaje or 0))
        if e.monto is not None and e.monto > 0:
            curr = e.moneda if e.moneda in ("PEN", "USD") else "PEN"
            spent_totals[curr] = round(spent_totals[curr] + float(e.monto), 2)
        if e.fecha and len(e.fecha) >= 7:
            try:
                m_num = int(e.fecha[5:7])
                if 1 <= m_num <= 12:
                    month_buckets[m_num].append(e)
                    if m_num <= 6:
                        h1_scores.append(float(e.puntaje or 0))
                    else:
                        h2_scores.append(float(e.puntaje or 0))
            except ValueError:
                pass

    top_reason = max(reason_counts.items(), key=lambda x: x[1])[0] if reason_counts else "Especial"
    top_zone_key = max(zone_counts.items(), key=lambda x: x[1])[0] if zone_counts else None
    top_zone = _pick_best_zone_display(zone_variants[top_zone_key]) if top_zone_key else None
    top_category = max(cat_counts.items(), key=lambda x: x[1])[0] if cat_counts else None
    would_return_pct = round((would_return_count / total) * 100) if total else 0
    top_categories = [
        {
            "name": name,
            "icon": cat_icons.get(name, "sparkles"),
            "count": count,
            "pct": round((count / total) * 100) if total else 0,
        }
        for name, count in sorted(cat_counts.items(), key=lambda x: x[1], reverse=True)[:3]
    ]

    # Annual 12-Month Timeline + Golden Month + Awards + H1 vs H2 comparison
    es_month_short = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]
    es_month_full = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
    ]
    monthly_timeline = []
    for m_num in range(1, 13):
        m_items = month_buckets.get(m_num, [])
        m_cnt = len(m_items)
        m_avg = round(sum(float(x.puntaje or 0) for x in m_items) / m_cnt, 2) if m_cnt else 0.0
        m_dorus = sum(1 for x in m_items if float(x.puntaje or 0) >= 9.0)
        monthly_timeline.append(
            {
                "month_num": m_num,
                "label": es_month_short[m_num - 1],
                "full_label": es_month_full[m_num - 1],
                "count": m_cnt,
                "avg_score": m_avg,
                "dorus_count": m_dorus,
            }
        )

    active_months = [m for m in monthly_timeline if m["count"] > 0]
    golden_month = (
        max(active_months, key=lambda m: (m["dorus_count"], m["avg_score"], m["count"]))
        if active_months
        else None
    )

    # Best Value Gem ("La Joya Calidad-Precio"): best score in $ or $$ (or lowest cost tier)
    budget_tier_rank = {"$": 1, "$$": 2, "$$$": 3, "$$$$": 4}
    value_candidates = [e for e in filtered if (e.rango_costo or "$$") in ("$", "$$")] or filtered
    best_value_exp = (
        max(
            value_candidates,
            key=lambda e: (float(e.puntaje or 0), -budget_tier_rank.get(e.rango_costo or "$$", 2)),
        )
        if value_candidates
        else None
    )

    awards = {
        "top_zone": (
            {
                "name": top_zone,
                "count": zone_counts[top_zone_key],
                "avg_score": round(sum(zone_scores[top_zone_key]) / len(zone_scores[top_zone_key]), 2),
            }
            if top_zone and top_zone_key
            else None
        ),
        "best_value": (
            {
                "nombre": best_value_exp.nombre,
                "puntaje": round(float(best_value_exp.puntaje), 1),
                "rango_costo": best_value_exp.rango_costo or "$",
                "categoria": best_value_exp.category.name if best_value_exp.category else "",
            }
            if best_value_exp
            else None
        ),
        "top_occasion": (
            {
                "name": top_reason,
                "count": reason_counts[top_reason],
            }
            if top_reason and reason_counts.get(top_reason, 0) > 0
            else None
        ),
    }

    half_year_comparison = {
        "h1_avg": round(sum(h1_scores) / len(h1_scores), 2) if h1_scores else None,
        "h2_avg": round(sum(h2_scores) / len(h2_scores), 2) if h2_scores else None,
        "h1_count": len(h1_scores),
        "h2_count": len(h2_scores),
    }

    photo_items = [e for e in filtered if e.foto and e.foto.strip()]
    # Evaluate all 50 trophies against the full space history so lifetime milestones
    # (consecutive months, 50/100 memories, 50 km constellation, >6m nostalgia) track accurately
    unlocked_badges, locked_badges = compute_achievements(experiences)

    return {
        "mode": mode,
        "selected_period": selected,
        "available_periods": periods,
        "total": total,
        "dorus_count": dorus_count,
        "exigencia": exigencia,
        "avg_score": avg_score,
        "categories_explored": cats_explored,
        "top_reason": top_reason,
        "top_zone": top_zone,
        "top_category": top_category,
        "would_return_pct": would_return_pct,
        "top_categories": top_categories,
        "spent_totals": dict(spent_totals),
        "monthly_timeline": monthly_timeline,
        "golden_month": golden_month,
        "awards": awards,
        "half_year_comparison": half_year_comparison,
        "badges": unlocked_badges,
        "locked_badges": locked_badges,
        "total_badges_catalog": len(unlocked_badges) + len(locked_badges),
        "doru_of_period": _serialize_experience(doru_of_period) if doru_of_period else None,
        "doru_items": [_serialize_experience(e) for e in doru_items[:12]],
        "para_repetir": [_serialize_experience(e) for e in para_repetir],
        "top_items": [_serialize_experience(e) for e in filtered[:5]],
        "photo_memories": [_serialize_experience(e) for e in photo_items[:16]],
    }


# ==============================================================================
# EXCEL EXPORT / IMPORT
# ==============================================================================


@app.get("/api/export/excel")
def export_excel(
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    data = export_db_to_excel_bytes(db, space_id=space_id)
    filename = f"Dorulet_Recuerdos_{datetime.now().strftime('%Y%m%d')}.xlsx"
    return StreamingResponse(
        iter([data]),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/import/excel")
async def import_excel(
    file: UploadFile = File(...),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xls")):
        raise HTTPException(status_code=400, detail="Por favor sube un archivo Excel (.xlsx).")
    content = await file.read()
    try:
        cat_count, exp_count = import_excel_into_db(db, content, space_id=space_id, replace_existing=True)
        _invalidate_space_cache(space_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"No se pudo importar el Excel: {exc}")
    return {
        "imported": True,
        "categories": cat_count,
        "experiences": exp_count,
        "message": f"Importación exitosa: {cat_count} categorías y {exp_count} experiencias guardadas.",
    }
