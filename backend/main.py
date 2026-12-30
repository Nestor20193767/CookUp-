"""
CookUp REST API — FastAPI Backend for Azure Container Apps + Azure SQL Database
"""

import json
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

from backend.auth_utils import (
    create_access_token,
    decode_access_token,
    format_invite_code,
    generate_invite_code,
    get_jwt_secret,
    hash_password,
    normalize_invite_code,
    verify_password,
)
from backend.database import Base, DB_ENGINE_KIND, SessionLocal, engine, get_db, wait_for_database_ready
from backend.geocoder import reverse_geocode, search_places
from backend.insights import (
    compute_insights_payload,
    extract_zone_display,
    pick_best_zone_display,
)
from backend.models import (
    Category,
    Experience,
    FeedbackReport,
    NotificationEvent,
    Orbit,
    OrbitDuel,
    OrbitDuelVote,
    OrbitMember,
    PushSubscription,
    SpaceSetting,
    User,
    WishlistItem,
    utc_now_iso,
)
from backend.push_service import (
    extract_cover_photo_bytes,
    get_or_create_vapid_keys,
    run_daily_push_triggers,
    send_duel_push_task,
    send_experience_push_task,
    send_orbit_joined_push_task,
    send_test_push,
    verify_cover_token,
)
from backend.schemas import (
    AuthLoginRequest,
    AuthRegisterRequest,
    AuthVerifyRequest,
    CategoryCreate,
    CategoryOut,
    CategoryUpdate,
    ChangePasswordRequest,
    ClaimLegacyRequest,
    DeleteAccountRequest,
    DuelCreate,
    DuelOut,
    DuelVoteOut,
    DuelVoteRequest,
    ExperienceCreate,
    ExperienceOut,
    ExperienceUpdate,
    FeedbackCreate,
    NotificationItemOut,
    OrbitCreateRequest,
    OrbitJoinRequest,
    OrbitMemberOut,
    OrbitOut,
    OrbitUpdateRequest,
    PushDeviceOut,
    PushPublicKeyOut,
    PushSubscribeRequest,
    PushUnsubscribeRequest,
    SpaceSettingsOut,
    SpaceSettingsUpdate,
    UserProfileOut,
    UserProfileUpdate,
    WishlistCreate,
    WishlistOut,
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

# Sliding-window rate limiter for auth & invite code endpoints (zero external deps)
_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[tuple[str, str], list[float]] = {}


def _client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd[:64]
    return (request.client.host if request.client else "unknown")[:64]


def _check_rate_limit(bucket: str, key: str, limit: int, window_seconds: float) -> None:
    now = time.monotonic()
    cutoff = now - window_seconds
    with _RATE_LOCK:
        hits = [t for t in _RATE_BUCKETS.get((bucket, key), []) if t > cutoff]
        if len(hits) >= limit:
            _RATE_BUCKETS[(bucket, key)] = hits
            raise HTTPException(
                status_code=429,
                detail="Demasiados intentos seguidos. Espera unos minutos e intenta nuevamente.",
            )
        hits.append(now)
        _RATE_BUCKETS[(bucket, key)] = hits
        if len(_RATE_BUCKETS) > 2000:
            _RATE_BUCKETS.clear()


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


ORBIT_DEFAULT_ICONS = {
    "pareja": "heart",
    "amigos": "users",
    "familia": "home",
    "trabajo": "briefcase",
    "otro": "sparkles",
}

AVATAR_PALETTE = ["#F2B84B", "#E87A5D", "#8B85F5", "#38BDF8", "#34D399", "#F472B6"]
VALID_CURRENCIES = ("PEN", "USD", "COP", "MXN", "ARS")


def _personal_space_id(user_id: str) -> str:
    return f"user_{user_id}"


def _extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
        return parts[1].strip()
    return None


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    token = _extract_bearer_token(authorization)
    if not token:
        raise HTTPException(status_code=401, detail="Inicia sesión para acceder a tu Álbum.")
    secret = get_jwt_secret(db)
    payload = decode_access_token(token, secret)
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Tu sesión expiró. Vuelve a iniciar sesión.")
    user = db.query(User).filter(User.id == payload["sub"]).first()
    if not user:
        raise HTTPException(status_code=401, detail="Cuenta no encontrada. Vuelve a iniciar sesión.")
    return user


def _get_user_allowed_spaces(db: Session, user: User) -> list[str]:
    orbit_rows = (
        db.query(OrbitMember.orbit_id)
        .filter(OrbitMember.user_id == user.id)
        .all()
    )
    return [_personal_space_id(user.id)] + [r[0] for r in orbit_rows]


def _ensure_space_initialized(db: Session, space_id: str) -> None:
    has_cat = db.query(Category.id).filter(Category.space_id == space_id).first()
    if not has_cat:
        initialize_clean_space(db, space_id)


def verify_access(
    authorization: Optional[str] = Header(default=None),
    x_cookup_space: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> str:
    """
    Validates Bearer JWT and strictly verifies that the authenticated user
    owns the requested personal space (Mi Álbum) or is a member of the requested Órbita.
    """
    user = get_current_user(authorization=authorization, db=db)
    personal = _personal_space_id(user.id)
    requested = (x_cookup_space or "").strip()[:64]

    if not requested or requested == personal or requested == "default":
        _ensure_space_initialized(db, personal)
        return personal

    membership = (
        db.query(OrbitMember)
        .filter(OrbitMember.orbit_id == requested, OrbitMember.user_id == user.id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="No tienes acceso a esta Órbita.")
    _ensure_space_initialized(db, requested)
    return requested


def _serialize_user(user: User) -> UserProfileOut:
    return UserProfileOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        avatar=user.avatar or "",
        avatar_color=user.avatar_color or "#F2B84B",
        personal_space_id=_personal_space_id(user.id),
        onboarding_done=bool(user.onboarding_done),
        created_at=user.created_at or "",
    )


def _serialize_orbit(db: Session, orbit: Orbit, viewer_user_id: str) -> OrbitOut:
    member_rows = (
        db.query(OrbitMember, User)
        .join(User, User.id == OrbitMember.user_id)
        .filter(OrbitMember.orbit_id == orbit.id)
        .order_by(OrbitMember.joined_at.asc(), OrbitMember.id.asc())
        .all()
    )
    members_out: list[OrbitMemberOut] = []
    viewer_role = "member"
    for m, u in member_rows:
        if u.id == viewer_user_id:
            viewer_role = m.role or "member"
        members_out.append(
            OrbitMemberOut(
                user_id=u.id,
                display_name=u.display_name,
                avatar=u.avatar or "",
                avatar_color=u.avatar_color or "#F2B84B",
                role=m.role or "member",
                joined_at=m.joined_at or "",
            )
        )
    return OrbitOut(
        id=orbit.id,
        name=orbit.name,
        orbit_type=orbit.orbit_type if orbit.orbit_type in ORBIT_DEFAULT_ICONS else "otro",
        icon=orbit.icon or ORBIT_DEFAULT_ICONS.get(orbit.orbit_type, "sparkles"),
        invite_code=orbit.invite_code,
        invite_code_formatted=format_invite_code(orbit.invite_code),
        role=viewer_role,
        is_admin=(viewer_role == "admin"),
        members=members_out,
        member_count=len(members_out),
        created_at=orbit.created_at or "",
    )


def _list_user_orbits(db: Session, user_id: str) -> list[OrbitOut]:
    rows = (
        db.query(Orbit)
        .join(OrbitMember, OrbitMember.orbit_id == Orbit.id)
        .filter(OrbitMember.user_id == user_id)
        .order_by(Orbit.created_at.asc())
        .all()
    )
    return [_serialize_orbit(db, o, user_id) for o in rows]


def _unique_invite_code(db: Session) -> str:
    for _ in range(30):
        code = generate_invite_code()
        exists = db.query(Orbit.id).filter(Orbit.invite_code == code).first()
        if not exists:
            return code
    return uuid.uuid4().hex[:6].upper()


def _find_or_create_category_in_space(
    db: Session, target_space_id: str, cat_name: str, cat_icon: str
) -> Category:
    _ensure_space_initialized(db, target_space_id)
    clean_name = (cat_name or "Recuerdos").strip()[:60]
    existing = (
        db.query(Category)
        .filter(
            Category.space_id == target_space_id,
            func.lower(Category.name) == clean_name.lower(),
        )
        .first()
    )
    if existing:
        return existing
    new_cat = Category(
        space_id=target_space_id,
        name=clean_name,
        icon=(cat_icon or pick_category_icon(clean_name))[:16],
        created_at=utc_now_iso(),
    )
    db.add(new_cat)
    db.flush()
    return new_cat


def _backup_user_memories_to_personal(db: Session, orbit_id: str, user: User) -> int:
    """
    Copies all memories authored by `user` inside `orbit_id` into `user_<id>` (Mi Álbum),
    strictly preventing duplicates via origin_id and (nombre, fecha, puntaje) fingerprint.
    """
    personal_space = _personal_space_id(user.id)
    _ensure_space_initialized(db, personal_space)

    authored = (
        db.query(Experience)
        .options(joinedload(Experience.category))
        .filter(Experience.space_id == orbit_id, Experience.author_user_id == user.id)
        .all()
    )
    if not authored:
        return 0

    existing_personal = (
        db.query(Experience)
        .options(defer(Experience.foto))
        .filter(Experience.space_id == personal_space)
        .all()
    )
    seen_origins: set[str] = set()
    seen_fingerprints: set[tuple[str, str, float]] = set()
    for p in existing_personal:
        seen_origins.add(p.id)
        if p.origin_id:
            seen_origins.add(p.origin_id)
        seen_fingerprints.add(
            ((p.nombre or "").strip().lower(), (p.fecha or "")[:10], round(float(p.puntaje or 0), 1))
        )

    copied = 0
    for mem in authored:
        root_origin = mem.origin_id or mem.id
        fp = (
            (mem.nombre or "").strip().lower(),
            (mem.fecha or "")[:10],
            round(float(mem.puntaje or 0), 1),
        )
        if root_origin in seen_origins or mem.id in seen_origins or fp in seen_fingerprints:
            continue

        cat_name = mem.category.name if mem.category else "Eventos & Salidas"
        cat_icon = mem.category.icon if mem.category else "sparkles"
        dest_cat = _find_or_create_category_in_space(db, personal_space, cat_name, cat_icon)

        clone = Experience(
            id=f"exp-{uuid.uuid4().hex[:8]}",
            space_id=personal_space,
            category_id=dest_cat.id,
            nombre=mem.nombre,
            puntaje=mem.puntaje,
            fecha=mem.fecha,
            direccion=mem.direccion or "",
            lat=mem.lat,
            lon=mem.lon,
            razon_especial=mem.razon_especial or "Casual / Salida cotidiana",
            comentarios=mem.comentarios or "",
            compania=mem.compania or "Solo",
            quien_fue=mem.quien_fue or "",
            rango_costo=mem.rango_costo or "$$",
            monto=mem.monto,
            moneda=mem.moneda or "PEN",
            volveria=mem.volveria or "¡Sin duda!",
            etiquetas=mem.etiquetas or "",
            foto=mem.foto or "",
            author_user_id=user.id,
            author_name=user.display_name,
            origin_id=root_origin,
            fecha_registro=mem.fecha_registro or utc_now_iso(),
        )
        db.add(clone)
        seen_origins.add(root_origin)
        seen_fingerprints.add(fp)
        copied += 1

    if copied > 0:
        _invalidate_space_cache(personal_space)
    return copied


def _legacy_album_count(db: Session) -> int:
    return int(
        db.query(func.count(Experience.id))
        .filter(Experience.space_id == "default")
        .scalar()
        or 0
    )


def _serialize_experience(exp: Experience, viewer_user_id: Optional[str] = None) -> ExperienceOut:
    is_orbit = (exp.space_id or "").startswith("orbit_")
    can_edit = True
    if is_orbit and viewer_user_id and exp.author_user_id:
        can_edit = exp.author_user_id == viewer_user_id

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
        author_user_id=exp.author_user_id,
        author_name=exp.author_name or "",
        can_edit=can_edit,
        fecha_registro=exp.fecha_registro or "",
    )


# ==============================================================================
# HEALTH, ACCOUNTS & AUTH
# ==============================================================================


@app.get("/api/health")
def health_check(db_ping: int = Query(default=0, alias="db")):
    db_ready = True
    if db_ping:
        try:
            wait_for_database_ready(max_attempts=4, base_delay=2.5)
        except Exception:
            db_ready = False
    return {
        "status": "ok" if db_ready else "waking",
        "service": "dorulet-api",
        "database": DB_ENGINE_KIND,
        "db_ready": db_ready,
        "auth_required": True,
        "account_mode": True,
        "timestamp": utc_now_iso(),
    }


@app.get("/api/auth/status")
def auth_status(db: Session = Depends(get_db)):
    legacy_cnt = _legacy_album_count(db)
    return {
        "auth_required": True,
        "account_mode": True,
        "has_legacy_album": legacy_cnt > 0,
        "legacy_count": legacy_cnt,
        "legacy_pin_required": bool(APP_ACCESS_CODE),
    }


@app.post("/api/auth/verify")
def auth_verify(_payload: AuthVerifyRequest):
    raise HTTPException(
        status_code=401,
        detail="¡Dorulet se actualizó con cuentas y Órbitas! Recarga o cierra y vuelve a abrir la app para iniciar sesión con tu correo.",
    )


@app.post("/api/auth/register", status_code=201)
def auth_register(
    payload: AuthRegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    _check_rate_limit("register", _client_ip(request), limit=12, window_seconds=900)
    if not payload.accepted_terms:
        raise HTTPException(
            status_code=400,
            detail="Debes aceptar la Política de Privacidad y Términos para crear tu cuenta.",
        )

    exists = db.query(User.id).filter(func.lower(User.email) == payload.email.lower()).first()
    if exists:
        raise HTTPException(
            status_code=409,
            detail="Ya existe una cuenta registrada con ese correo electrónico.",
        )

    user_id = f"usr_{uuid.uuid4().hex[:12]}"
    color = AVATAR_PALETTE[sum(ord(c) for c in payload.email) % len(AVATAR_PALETTE)]
    user = User(
        id=user_id,
        email=payload.email,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name,
        avatar="",
        avatar_color=color,
        onboarding_done=0,
        accepted_terms_at=utc_now_iso(),
        created_at=utc_now_iso(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    # Initialize user's private Mi Álbum space immediately with their regional default currency
    personal_sid = _personal_space_id(user.id)
    initialize_clean_space(db, personal_sid)
    if payload.default_currency in VALID_CURRENCIES:
        p_setting = db.query(SpaceSetting).filter(SpaceSetting.space_id == personal_sid).first()
        if p_setting:
            p_setting.currency = payload.default_currency
            p_setting.updated_at = utc_now_iso()
            db.commit()

    secret = get_jwt_secret(db)
    token = create_access_token(user.id, user.email, secret)
    legacy_cnt = _legacy_album_count(db)
    return {
        "token": token,
        "user": _serialize_user(user).model_dump(),
        "orbits": [],
        "has_legacy_album": legacy_cnt > 0,
        "legacy_count": legacy_cnt,
        "legacy_pin_required": bool(APP_ACCESS_CODE),
    }


@app.post("/api/auth/login")
def auth_login(
    payload: AuthLoginRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    _check_rate_limit(
        "login",
        f"{_client_ip(request)}:{payload.email.lower()}",
        limit=15,
        window_seconds=300,
    )
    user = db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Correo o contraseña incorrectos.")

    _ensure_space_initialized(db, _personal_space_id(user.id))
    secret = get_jwt_secret(db)
    token = create_access_token(user.id, user.email, secret)
    orbits = _list_user_orbits(db, user.id)
    legacy_cnt = _legacy_album_count(db)
    return {
        "token": token,
        "user": _serialize_user(user).model_dump(),
        "orbits": [o.model_dump() for o in orbits],
        "has_legacy_album": legacy_cnt > 0,
        "legacy_count": legacy_cnt,
        "legacy_pin_required": bool(APP_ACCESS_CODE),
    }


@app.get("/api/auth/me")
def auth_me(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    personal = _personal_space_id(user.id)
    _ensure_space_initialized(db, personal)
    orbits = _list_user_orbits(db, user.id)
    allowed_spaces = [personal] + [o.id for o in orbits]

    # Personal stats across user's own Mi Álbum + memories they authored in Órbitas
    own_exps = (
        db.query(Experience)
        .options(joinedload(Experience.category), defer(Experience.foto))
        .filter(
            Experience.space_id.in_(allowed_spaces),
            (Experience.space_id == personal) | (Experience.author_user_id == user.id),
        )
        .all()
    )
    # Deduplicate by origin_id/id so shared copies aren't double-counted in personal stats
    seen_roots: set[str] = set()
    unique_own: list[Experience] = []
    for e in own_exps:
        root = e.origin_id or e.id
        if root in seen_roots:
            continue
        seen_roots.add(root)
        unique_own.append(e)

    total_memories = len(unique_own)
    total_dorus = sum(1 for e in unique_own if float(e.puntaje or 0) >= 9.0)
    unlocked_badges, _ = compute_achievements(unique_own)
    legacy_cnt = _legacy_album_count(db)

    return {
        "user": _serialize_user(user).model_dump(),
        "orbits": [o.model_dump() for o in orbits],
        "stats": {
            "total_memories": total_memories,
            "total_dorus": total_dorus,
            "orbits_count": len(orbits),
            "unlocked_badges": len(unlocked_badges),
        },
        "has_legacy_album": legacy_cnt > 0,
        "legacy_count": legacy_cnt,
        "legacy_pin_required": bool(APP_ACCESS_CODE),
    }


@app.patch("/api/auth/profile")
def update_profile(
    payload: UserProfileUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    name_changed = False
    if payload.display_name is not None:
        clean_name = payload.display_name.strip()
        if len(clean_name) < 2:
            raise HTTPException(status_code=400, detail="El nombre debe tener al menos 2 caracteres.")
        if clean_name != user.display_name:
            user.display_name = clean_name
            name_changed = True
    if payload.avatar is not None:
        user.avatar = payload.avatar.strip()
    if payload.avatar_color is not None and payload.avatar_color.strip():
        user.avatar_color = payload.avatar_color.strip()[:16]
    if payload.onboarding_done is not None:
        user.onboarding_done = 1 if payload.onboarding_done else 0

    if name_changed:
        db.query(Experience).filter(Experience.author_user_id == user.id).update(
            {Experience.author_name: user.display_name},
            synchronize_session=False,
        )

    db.commit()
    db.refresh(user)
    return {"user": _serialize_user(user).model_dump()}


@app.post("/api/auth/change-password")
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="La contraseña actual no es correcta.")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"ok": True}


@app.get("/api/auth/export-json")
def export_user_data_json(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    personal = _personal_space_id(user.id)
    orbits = _list_user_orbits(db, user.id)
    allowed_spaces = [personal] + [o.id for o in orbits]

    rows = (
        db.query(Experience)
        .options(joinedload(Experience.category))
        .filter(
            Experience.space_id.in_(allowed_spaces),
            (Experience.space_id == personal) | (Experience.author_user_id == user.id),
        )
        .order_by(Experience.fecha.desc())
        .all()
    )

    export_payload = {
        "exported_at": utc_now_iso(),
        "privacy_notice": "Portabilidad de Datos Personales — Dorulet",
        "profile": _serialize_user(user).model_dump(),
        "orbits": [
            {
                "id": o.id,
                "name": o.name,
                "orbit_type": o.orbit_type,
                "role": o.role,
                "member_count": o.member_count,
            }
            for o in orbits
        ],
        "memories": [
            {
                **_serialize_experience(e, user.id).model_dump(),
                "space_id": e.space_id,
            }
            for e in rows
        ],
    }
    raw_bytes = json.dumps(export_payload, ensure_ascii=False, indent=2).encode("utf-8")
    filename = f"Dorulet_MisDatos_{datetime.now().strftime('%Y%m%d')}.json"
    return StreamingResponse(
        iter([raw_bytes]),
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.delete("/api/auth/account")
def delete_user_account(
    payload: DeleteAccountRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=400, detail="Contraseña incorrecta. No se eliminó la cuenta.")

    personal = _personal_space_id(user.id)

    # Handle memberships cleanly (promote oldest member if admin; delete empty orbits)
    memberships = db.query(OrbitMember).filter(OrbitMember.user_id == user.id).all()
    for m in memberships:
        oid = m.orbit_id
        was_admin = m.role == "admin"
        db.delete(m)
        db.flush()

        remaining = (
            db.query(OrbitMember)
            .filter(OrbitMember.orbit_id == oid)
            .order_by(OrbitMember.joined_at.asc(), OrbitMember.id.asc())
            .all()
        )
        if not remaining:
            db.query(Experience).filter(Experience.space_id == oid).delete(synchronize_session=False)
            db.query(Category).filter(Category.space_id == oid).delete(synchronize_session=False)
            db.query(SpaceSetting).filter(SpaceSetting.space_id == oid).delete(synchronize_session=False)
            db.query(NotificationEvent).filter(NotificationEvent.space_id == oid).delete(synchronize_session=False)
            db.query(Orbit).filter(Orbit.id == oid).delete(synchronize_session=False)
            _invalidate_space_cache(oid)
        elif was_admin and not any(r.role == "admin" for r in remaining):
            remaining[0].role = "admin"

    # Delete personal space data, user's own notifications & push devices
    db.query(Experience).filter(Experience.space_id == personal).delete(synchronize_session=False)
    db.query(Category).filter(Category.space_id == personal).delete(synchronize_session=False)
    db.query(SpaceSetting).filter(SpaceSetting.space_id == personal).delete(synchronize_session=False)
    db.query(NotificationEvent).filter(
        (NotificationEvent.user_id == user.id) | (NotificationEvent.space_id == personal)
    ).delete(synchronize_session=False)
    db.query(PushSubscription).filter(
        (PushSubscription.user_id == user.id) | (PushSubscription.space_id == personal)
    ).delete(synchronize_session=False)
    db.delete(user)
    db.commit()
    _invalidate_space_cache(personal)
    return {"deleted": True}


# ==============================================================================
# ÓRBITAS (SHARED SPACES — LIFE360-INSPIRED)
# ==============================================================================


@app.get("/api/orbits", response_model=list[OrbitOut])
def list_orbits(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _list_user_orbits(db, user.id)


@app.post("/api/orbits", response_model=OrbitOut, status_code=201)
def create_orbit(
    payload: OrbitCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    orbit_id = f"orbit_{uuid.uuid4().hex[:10]}"
    icon = (payload.icon or "").strip() or ORBIT_DEFAULT_ICONS.get(payload.orbit_type, "sparkles")
    code = _unique_invite_code(db)

    orbit = Orbit(
        id=orbit_id,
        name=payload.name,
        orbit_type=payload.orbit_type,
        icon=icon[:24],
        invite_code=code,
        created_by=user.id,
        created_at=utc_now_iso(),
    )
    db.add(orbit)
    db.flush()
    db.add(
        OrbitMember(
            orbit_id=orbit_id,
            user_id=user.id,
            role="admin",
            joined_at=utc_now_iso(),
        )
    )
    db.commit()
    initialize_clean_space(db, orbit_id)
    return _serialize_orbit(db, orbit, user.id)


@app.get("/api/orbits/preview/{code}")
def preview_orbit_by_code(
    code: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_rate_limit("orbit_code", user.id, limit=25, window_seconds=300)
    norm = normalize_invite_code(code)
    if len(norm) < 4:
        raise HTTPException(status_code=404, detail="Código de Órbita inválido o expirado.")

    orbit = db.query(Orbit).filter(Orbit.invite_code == norm).first()
    if not orbit:
        raise HTTPException(status_code=404, detail="Código de Órbita inválido o expirado.")

    serialized = _serialize_orbit(db, orbit, user.id)
    already_member = any(m.user_id == user.id for m in serialized.members)
    is_full = (orbit.orbit_type == "pareja") and (serialized.member_count >= 2) and (not already_member)
    return {
        "orbit": serialized.model_dump(),
        "already_member": already_member,
        "is_full": is_full,
    }


@app.post("/api/orbits/join")
def join_orbit(
    payload: OrbitJoinRequest,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_rate_limit("orbit_code", user.id, limit=25, window_seconds=300)
    norm = normalize_invite_code(payload.code)
    orbit = db.query(Orbit).filter(Orbit.invite_code == norm).first()
    if not orbit:
        raise HTTPException(status_code=404, detail="Código de Órbita inválido o expirado.")

    existing = (
        db.query(OrbitMember)
        .filter(OrbitMember.orbit_id == orbit.id, OrbitMember.user_id == user.id)
        .first()
    )
    if existing:
        return {
            "already_member": True,
            "orbit": _serialize_orbit(db, orbit, user.id).model_dump(),
        }

    current_count = db.query(func.count(OrbitMember.id)).filter(OrbitMember.orbit_id == orbit.id).scalar() or 0
    if orbit.orbit_type == "pareja" and current_count >= 2:
        raise HTTPException(
            status_code=409,
            detail="Esta Órbita de Pareja ya está completa (máximo 2 personas).",
        )

    db.add(
        OrbitMember(
            orbit_id=orbit.id,
            user_id=user.id,
            role="member",
            joined_at=utc_now_iso(),
        )
    )
    db.commit()

    background_tasks.add_task(
        send_orbit_joined_push_task,
        SessionLocal,
        orbit.id,
        orbit.name,
        user.id,
        user.display_name,
    )

    return {
        "already_member": False,
        "orbit": _serialize_orbit(db, orbit, user.id).model_dump(),
    }


@app.patch("/api/orbits/{orbit_id}", response_model=OrbitOut)
def update_orbit(
    orbit_id: str,
    payload: OrbitUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = (
        db.query(OrbitMember)
        .filter(OrbitMember.orbit_id == orbit_id, OrbitMember.user_id == user.id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Órbita no encontrada.")
    if membership.role != "admin":
        raise HTTPException(status_code=403, detail="Solo el administrador puede editar esta Órbita.")

    orbit = db.query(Orbit).filter(Orbit.id == orbit_id).first()
    if not orbit:
        raise HTTPException(status_code=404, detail="Órbita no encontrada.")

    if payload.orbit_type == "pareja":
        cnt = db.query(func.count(OrbitMember.id)).filter(OrbitMember.orbit_id == orbit_id).scalar() or 0
        if cnt > 2:
            raise HTTPException(
                status_code=400,
                detail="No puedes cambiar a tipo Pareja una Órbita con más de 2 integrantes.",
            )

    if payload.name is not None:
        orbit.name = payload.name.strip()
    if payload.orbit_type is not None:
        orbit.orbit_type = payload.orbit_type
        if payload.icon is None:
            orbit.icon = ORBIT_DEFAULT_ICONS.get(payload.orbit_type, "sparkles")
    if payload.icon is not None and payload.icon.strip():
        orbit.icon = payload.icon.strip()[:24]

    db.commit()
    db.refresh(orbit)
    return _serialize_orbit(db, orbit, user.id)


@app.post("/api/orbits/{orbit_id}/regenerate-code", response_model=OrbitOut)
def regenerate_orbit_code(
    orbit_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = (
        db.query(OrbitMember)
        .filter(OrbitMember.orbit_id == orbit_id, OrbitMember.user_id == user.id)
        .first()
    )
    if not membership or membership.role != "admin":
        raise HTTPException(status_code=403, detail="Solo el administrador puede regenerar el código.")

    orbit = db.query(Orbit).filter(Orbit.id == orbit_id).first()
    if not orbit:
        raise HTTPException(status_code=404, detail="Órbita no encontrada.")

    orbit.invite_code = _unique_invite_code(db)
    db.commit()
    db.refresh(orbit)
    return _serialize_orbit(db, orbit, user.id)


@app.post("/api/orbits/{orbit_id}/leave")
def leave_orbit(
    orbit_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = (
        db.query(OrbitMember)
        .filter(OrbitMember.orbit_id == orbit_id, OrbitMember.user_id == user.id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="No perteneces a esta Órbita.")

    # Rule 3: Backup user's authored memories to Mi Álbum with ZERO duplicates
    backed_up = _backup_user_memories_to_personal(db, orbit_id, user)

    was_admin = membership.role == "admin"
    db.delete(membership)
    db.flush()

    remaining = (
        db.query(OrbitMember)
        .filter(OrbitMember.orbit_id == orbit_id)
        .order_by(OrbitMember.joined_at.asc(), OrbitMember.id.asc())
        .all()
    )
    if not remaining:
        db.query(Experience).filter(Experience.space_id == orbit_id).delete(synchronize_session=False)
        db.query(Category).filter(Category.space_id == orbit_id).delete(synchronize_session=False)
        db.query(SpaceSetting).filter(SpaceSetting.space_id == orbit_id).delete(synchronize_session=False)
        db.query(NotificationEvent).filter(NotificationEvent.space_id == orbit_id).delete(synchronize_session=False)
        db.query(Orbit).filter(Orbit.id == orbit_id).delete(synchronize_session=False)
    elif was_admin and not any(r.role == "admin" for r in remaining):
        remaining[0].role = "admin"

    db.commit()
    _invalidate_space_cache(orbit_id)
    return {"left": True, "orbit_id": orbit_id, "backed_up_count": backed_up}


@app.delete("/api/orbits/{orbit_id}")
def delete_orbit(
    orbit_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = (
        db.query(OrbitMember)
        .filter(OrbitMember.orbit_id == orbit_id, OrbitMember.user_id == user.id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Órbita no encontrada.")
    if membership.role != "admin":
        raise HTTPException(status_code=403, detail="Solo el administrador puede eliminar esta Órbita.")

    # Rule 3: Every member keeps a duplicate-free copy of their own authored memories in Mi Álbum
    member_users = (
        db.query(User)
        .join(OrbitMember, OrbitMember.user_id == User.id)
        .filter(OrbitMember.orbit_id == orbit_id)
        .all()
    )
    total_backed_up = 0
    for mu in member_users:
        total_backed_up += _backup_user_memories_to_personal(db, orbit_id, mu)

    db.query(Experience).filter(Experience.space_id == orbit_id).delete(synchronize_session=False)
    db.query(Category).filter(Category.space_id == orbit_id).delete(synchronize_session=False)
    db.query(SpaceSetting).filter(SpaceSetting.space_id == orbit_id).delete(synchronize_session=False)
    db.query(NotificationEvent).filter(NotificationEvent.space_id == orbit_id).delete(synchronize_session=False)
    db.query(OrbitMember).filter(OrbitMember.orbit_id == orbit_id).delete(synchronize_session=False)
    db.query(Orbit).filter(Orbit.id == orbit_id).delete(synchronize_session=False)
    db.commit()
    _invalidate_space_cache(orbit_id)
    return {"deleted": True, "orbit_id": orbit_id, "backed_up_count": total_backed_up}


@app.post("/api/orbits/claim-legacy")
def claim_legacy_album(
    payload: ClaimLegacyRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Zero-loss migration for pre-account memories stored in space_id='default':
    Moves all legacy categories, experiences & settings into a brand-new 'Pareja' Órbita
    owned by the claiming user (preserving VAPID keys on 'default').
    """
    if APP_ACCESS_CODE and (payload.pin or "").strip() != APP_ACCESS_CODE:
        raise HTTPException(status_code=401, detail="El PIN anterior no coincide.")

    legacy_cnt = _legacy_album_count(db)
    if legacy_cnt == 0:
        raise HTTPException(status_code=404, detail="No hay un álbum anterior pendiente por importar.")

    orbit_id = f"orbit_{uuid.uuid4().hex[:10]}"
    code = _unique_invite_code(db)
    orbit = Orbit(
        id=orbit_id,
        name=payload.orbit_name.strip() or "Nuestra Órbita",
        orbit_type="pareja",
        icon="heart",
        invite_code=code,
        created_by=user.id,
        created_at=utc_now_iso(),
    )
    db.add(orbit)
    db.flush()
    db.add(
        OrbitMember(
            orbit_id=orbit_id,
            user_id=user.id,
            role="admin",
            joined_at=utc_now_iso(),
        )
    )

    # Preserve currency/notification preferences from 'default' onto the new Orbit
    legacy_setting = db.query(SpaceSetting).filter(SpaceSetting.space_id == "default").first()
    db.add(
        SpaceSetting(
            space_id=orbit_id,
            currency=legacy_setting.currency if legacy_setting else "PEN",
            notify_memories=legacy_setting.notify_memories if legacy_setting else 1,
            notify_achievements=legacy_setting.notify_achievements if legacy_setting else 1,
            notify_wrapped=legacy_setting.notify_wrapped if legacy_setting else 1,
            updated_at=utc_now_iso(),
        )
    )

    # Move legacy categories & experiences cleanly into the new Orbit
    db.query(Category).filter(Category.space_id == "default").update(
        {Category.space_id: orbit_id},
        synchronize_session=False,
    )
    legacy_exps = db.query(Experience).filter(Experience.space_id == "default").all()
    for e in legacy_exps:
        e.space_id = orbit_id
        if not e.author_user_id:
            e.author_user_id = user.id
        if not e.author_name:
            e.author_name = user.display_name
        if not e.origin_id:
            e.origin_id = e.id

    db.query(NotificationEvent).filter(NotificationEvent.space_id == "default").update(
        {NotificationEvent.space_id: orbit_id},
        synchronize_session=False,
    )
    db.commit()
    _invalidate_space_cache("default")
    _invalidate_space_cache(orbit_id)
    return {
        "claimed": True,
        "migrated_count": len(legacy_exps),
        "orbit": _serialize_orbit(db, orbit, user.id).model_dump(),
    }


@app.get("/api/zones")
def list_zones(
    region: str = Query(default="", max_length=12),
    tz: str = Query(default="", max_length=64),
):
    """
    Returns curated Peru/Lima quick-zone chips ONLY when the caller is in Peru
    (region=PE or America/Lima timezone). International users receive an empty list
    so Lima neighborhoods never appear in NYC, CDMX, Bogotá, or Buenos Aires.
    """
    is_peru = region.strip().upper() == "PE" or "lima" in tz.strip().lower()
    if not is_peru:
        return []
    return [
        {"label": label, "nombre": info["nombre"], "lat": info["lat"], "lon": info["lon"]}
        for label, info in POPULAR_ZONES.items()
    ]


@app.get("/api/places/search")
def api_search_places(
    q: str = Query(..., min_length=2, max_length=120),
    lat: Optional[float] = Query(default=None, ge=-90.0, le=90.0),
    lon: Optional[float] = Query(default=None, ge=-180.0, le=180.0),
    lang: str = Query(default="es", max_length=12),
    _space_id: str = Depends(verify_access),
):
    return search_places(q, bias_lat=lat, bias_lon=lon, limit=6, lang=lang)


@app.get("/api/places/reverse")
def api_reverse_place(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
    lang: str = Query(default="es", max_length=12),
    _space_id: str = Depends(verify_access),
):
    return reverse_geocode(lat, lon, lang=lang)


# ==============================================================================
# SPACE SETTINGS (MULTI-CURRENCY: PEN / USD / COP / MXN / ARS)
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
        currency=setting.currency if setting.currency in VALID_CURRENCIES else "PEN",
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
        currency=setting.currency if setting.currency in VALID_CURRENCIES else "PEN",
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
    user: User = Depends(get_current_user),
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

    if space_id.startswith("orbit_"):
        other_authored = (
            db.query(func.count(Experience.id))
            .filter(
                Experience.category_id == cat.id,
                Experience.space_id == space_id,
                Experience.author_user_id.isnot(None),
                Experience.author_user_id != user.id,
            )
            .scalar()
            or 0
        )
        if other_authored > 0:
            raise HTTPException(
                status_code=409,
                detail="Esta categoría contiene recuerdos de otros integrantes de la Órbita. No puede eliminarse.",
            )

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
    user: User = Depends(get_current_user),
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

    return [_serialize_experience(e, user.id) for e in items]


@app.post("/api/experiences", response_model=ExperienceOut, status_code=201)
def create_experience(
    payload: ExperienceCreate,
    request: Request,
    background_tasks: BackgroundTasks,
    x_push_endpoint: Optional[str] = Header(default=None),
    user: User = Depends(get_current_user),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    allowed_spaces = set(_get_user_allowed_spaces(db, user))
    requested_targets = [
        s.strip() for s in (payload.target_spaces or []) if s and s.strip() in allowed_spaces
    ]
    # Primary target is the first requested destination (or active space_id)
    primary_space = requested_targets[0] if requested_targets else space_id
    extra_spaces = [s for s in dict.fromkeys(requested_targets) if s != primary_space]

    # Resolve category in active space first to capture its name & icon
    source_cat = (
        db.query(Category)
        .filter(Category.id == payload.category_id, Category.space_id == space_id)
        .first()
    )
    if not source_cat:
        source_cat = (
            db.query(Category)
            .filter(Category.id == payload.category_id, Category.space_id == primary_space)
            .first()
        )
    if not source_cat:
        raise HTTPException(status_code=404, detail="La categoría seleccionada no existe.")

    primary_cat = (
        source_cat
        if source_cat.space_id == primary_space
        else _find_or_create_category_in_space(db, primary_space, source_cat.name, source_cat.icon)
    )

    compania_val = payload.compania.strip() or "En Pareja"
    quien_fue_val = (
        user.display_name
        if compania_val == "Solo"
        else payload.quien_fue.strip()
    )

    # Snapshot unlocked achievement IDs before insert to detect newly earned medals
    existing_for_badges = (
        db.query(Experience)
        .options(joinedload(Experience.category), defer(Experience.foto))
        .filter(Experience.space_id == primary_space)
        .all()
    )
    prev_unlocked_ids = {b["id"] for b in compute_achievements(existing_for_badges)[0]}

    root_id = f"exp-{uuid.uuid4().hex[:8]}"
    now_iso = utc_now_iso()
    exp = Experience(
        id=root_id,
        space_id=primary_space,
        category_id=primary_cat.id,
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
        author_user_id=user.id,
        author_name=user.display_name,
        origin_id=root_id,
        fecha_registro=now_iso,
    )
    db.add(exp)

    extra_created: list[tuple[str, str, list[dict]]] = []
    for dest_space in extra_spaces:
        dest_cat = _find_or_create_category_in_space(
            db, dest_space, source_cat.name, source_cat.icon
        )
        dest_existing = (
            db.query(Experience)
            .options(joinedload(Experience.category), defer(Experience.foto))
            .filter(Experience.space_id == dest_space)
            .all()
        )
        dest_prev_ids = {b["id"] for b in compute_achievements(dest_existing)[0]}

        clone_id = f"exp-{uuid.uuid4().hex[:8]}"
        clone = Experience(
            id=clone_id,
            space_id=dest_space,
            category_id=dest_cat.id,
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
            author_user_id=user.id,
            author_name=user.display_name,
            origin_id=root_id,
            fecha_registro=now_iso,
        )
        db.add(clone)
        dest_after = compute_achievements([*dest_existing, clone])[0]
        dest_new_badges = [b for b in dest_after if b["id"] not in dest_prev_ids]
        extra_created.append((dest_space, clone_id, dest_new_badges))

    db.commit()
    db.refresh(exp)
    _invalidate_space_cache(primary_space)
    for dest_space, _, _ in extra_created:
        _invalidate_space_cache(dest_space)

    after_unlocked = compute_achievements([*existing_for_badges, exp])[0]
    newly_unlocked_badges = [b for b in after_unlocked if b["id"] not in prev_unlocked_ids]

    # Notify subscribed devices + persist Notification Center entries asynchronously
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or ""
    api_base_url = f"{proto}://{host}" if host else str(request.base_url).rstrip("/")
    background_tasks.add_task(
        send_experience_push_task,
        SessionLocal,
        primary_space,
        exp.id,
        api_base_url,
        x_push_endpoint,
        newly_unlocked_badges,
    )
    for dest_space, clone_id, dest_badges in extra_created:
        background_tasks.add_task(
            send_experience_push_task,
            SessionLocal,
            dest_space,
            clone_id,
            api_base_url,
            x_push_endpoint,
            dest_badges,
        )

    return _serialize_experience(exp, user.id)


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

    _, canonical_priv = get_or_create_vapid_keys(db, "default")
    valid = verify_cover_token(exp.id, t, canonical_priv)
    if not valid and exp.space_id != "default":
        _, legacy_priv = get_or_create_vapid_keys(db, exp.space_id)
        valid = verify_cover_token(exp.id, t, legacy_priv)
    if not valid:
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


def _list_user_push_devices(
    db: Session, user_id: str, current_endpoint: Optional[str] = None
) -> list[PushDeviceOut]:
    rows = (
        db.query(PushSubscription)
        .filter(PushSubscription.user_id == user_id)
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
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pub, _ = get_or_create_vapid_keys(db, "default")
    devices = _list_user_push_devices(db, user.id, current_endpoint=x_push_endpoint)
    return PushPublicKeyOut(
        public_key=pub,
        subscribed_count=len(devices),
        enabled=True,
        devices=devices,
    )


@app.post("/api/push/subscribe")
def subscribe_push(
    payload: PushSubscribeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    personal = _personal_space_id(user.id)
    clean_ep = payload.endpoint.strip()
    prev_ep = (payload.previous_endpoint or "").strip()
    dev_id = (payload.device_id or "").strip()[:36]
    base_ua = _strip_device_tag(payload.user_agent)[:190]
    tagged_ua = f"{base_ua} [dev:{dev_id}]"[:250] if dev_id else base_ua[:250]

    all_subs = (
        db.query(PushSubscription)
        .filter(
            (PushSubscription.user_id == user.id)
            | (PushSubscription.endpoint == clean_ep)
        )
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
        existing.space_id = personal
        existing.user_id = user.id
        existing.p256dh = payload.p256dh.strip()
        existing.auth = payload.auth.strip()
        existing.user_agent = tagged_ua
    else:
        db.add(
            PushSubscription(
                space_id=personal,
                user_id=user.id,
                endpoint=clean_ep,
                p256dh=payload.p256dh.strip(),
                auth=payload.auth.strip(),
                user_agent=tagged_ua,
                created_at=utc_now_iso(),
            )
        )
    db.commit()
    devices = _list_user_push_devices(db, user.id, current_endpoint=clean_ep)
    return {
        "subscribed": True,
        "subscribed_count": len(devices),
        "devices": [d.model_dump() for d in devices],
    }


@app.post("/api/push/unsubscribe")
def unsubscribe_push(
    payload: PushUnsubscribeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(PushSubscription).filter(
        PushSubscription.user_id == user.id,
        PushSubscription.endpoint == payload.endpoint.strip(),
    ).delete(synchronize_session=False)
    db.commit()
    devices = _list_user_push_devices(db, user.id)
    return {
        "subscribed": False,
        "subscribed_count": len(devices),
        "devices": [d.model_dump() for d in devices],
    }


@app.delete("/api/push/devices/{sub_id}")
def delete_push_device(
    sub_id: int,
    x_push_endpoint: Optional[str] = Header(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(PushSubscription)
        .filter(PushSubscription.id == sub_id, PushSubscription.user_id == user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Dispositivo no encontrado.")
    db.delete(row)
    db.commit()
    devices = _list_user_push_devices(db, user.id, current_endpoint=x_push_endpoint)
    return {
        "deleted": True,
        "subscribed_count": len(devices),
        "devices": [d.model_dump() for d in devices],
    }


@app.post("/api/push/test")
def test_push_notification(
    x_push_endpoint: Optional[str] = Header(default=None),
    user: User = Depends(get_current_user),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    result = send_test_push(
        db, space_id, target_endpoint=x_push_endpoint, user_id=user.id
    )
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

    space_ids = [
        r[0]
        for r in db.query(SpaceSetting.space_id).distinct().all()
        if r[0] and not r[0].startswith("__") and r[0] != "default"
    ]
    results = [run_daily_push_triggers(db, sid, api_base_url) for sid in space_ids]
    return {"ok": True, "spaces": results}


# ==============================================================================
# IN-APP NOTIFICATION CENTER (BELL ICON IN HEADER — PER-USER ISOLATED INBOX)
# ==============================================================================


def _user_notifications_filter(user: User, allowed_spaces: list[str]):
    """
    Matches notifications belonging exclusively to this user's inbox
    (user_id == user.id) plus legacy personal rows (user_id IS NULL in Mi Álbum),
    so reading or deleting notifications never affects other Orbit members.
    """
    personal = _personal_space_id(user.id)
    return (
        (NotificationEvent.user_id == user.id) & NotificationEvent.space_id.in_(allowed_spaces)
    ) | (
        NotificationEvent.user_id.is_(None) & (NotificationEvent.space_id == personal)
    )


@app.get("/api/notifications")
def list_notifications(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed = _get_user_allowed_spaces(db, user)
    rows = (
        db.query(NotificationEvent)
        .filter(_user_notifications_filter(user, allowed))
        .order_by(NotificationEvent.id.desc())
        .limit(35)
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
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed = _get_user_allowed_spaces(db, user)
    db.query(NotificationEvent).filter(
        _user_notifications_filter(user, allowed),
        NotificationEvent.is_read == 0,
    ).update({NotificationEvent.is_read: 1}, synchronize_session=False)
    db.commit()
    return {"ok": True, "unread_count": 0}


@app.post("/api/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed = _get_user_allowed_spaces(db, user)
    row = (
        db.query(NotificationEvent)
        .filter(NotificationEvent.id == notif_id, _user_notifications_filter(user, allowed))
        .first()
    )
    if row and not row.is_read:
        row.is_read = 1
        db.commit()
    unread = (
        db.query(func.count(NotificationEvent.id))
        .filter(_user_notifications_filter(user, allowed), NotificationEvent.is_read == 0)
        .scalar()
        or 0
    )
    return {"ok": True, "unread_count": int(unread)}


@app.delete("/api/notifications/{notif_id}")
def delete_notification(
    notif_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed = _get_user_allowed_spaces(db, user)
    row = (
        db.query(NotificationEvent)
        .filter(NotificationEvent.id == notif_id, _user_notifications_filter(user, allowed))
        .first()
    )
    if row:
        db.delete(row)
        db.commit()
    unread = (
        db.query(func.count(NotificationEvent.id))
        .filter(_user_notifications_filter(user, allowed), NotificationEvent.is_read == 0)
        .scalar()
        or 0
    )
    return {"deleted": True, "id": notif_id, "unread_count": int(unread)}


@app.delete("/api/notifications")
def clear_all_notifications(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed = _get_user_allowed_spaces(db, user)
    db.query(NotificationEvent).filter(_user_notifications_filter(user, allowed)).delete(
        synchronize_session=False
    )
    db.commit()
    return {"cleared": True, "unread_count": 0}


@app.put("/api/experiences/{exp_id}", response_model=ExperienceOut)
def update_experience(
    exp_id: str,
    payload: ExperienceUpdate,
    user: User = Depends(get_current_user),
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

    # Rule 4: Inside an Órbita, only the author may edit their memory
    # (or the Orbit admin if the original author is no longer in the Orbit)
    if space_id.startswith("orbit_") and exp.author_user_id and exp.author_user_id != user.id:
        author_still_member = (
            db.query(OrbitMember.id)
            .filter(OrbitMember.orbit_id == space_id, OrbitMember.user_id == exp.author_user_id)
            .first()
        )
        caller_is_admin = (
            db.query(OrbitMember.id)
            .filter(
                OrbitMember.orbit_id == space_id,
                OrbitMember.user_id == user.id,
                OrbitMember.role == "admin",
            )
            .first()
        )
        if author_still_member or not caller_is_admin:
            raise HTTPException(
                status_code=403,
                detail="Solo el autor puede editar este recuerdo dentro de la Órbita.",
            )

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

    if exp.compania == "Solo" and not (exp.quien_fue or "").strip():
        exp.quien_fue = user.display_name

    db.commit()
    db.refresh(exp)
    _invalidate_space_cache(space_id)
    return _serialize_experience(exp, user.id)


@app.delete("/api/experiences/{exp_id}")
def delete_experience(
    exp_id: str,
    user: User = Depends(get_current_user),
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

    # Rule 4: Inside an Órbita, only the author may delete their memory
    # (or the Orbit admin if the original author is no longer in the Orbit)
    if space_id.startswith("orbit_") and exp.author_user_id and exp.author_user_id != user.id:
        author_still_member = (
            db.query(OrbitMember.id)
            .filter(OrbitMember.orbit_id == space_id, OrbitMember.user_id == exp.author_user_id)
            .first()
        )
        caller_is_admin = (
            db.query(OrbitMember.id)
            .filter(
                OrbitMember.orbit_id == space_id,
                OrbitMember.user_id == user.id,
                OrbitMember.role == "admin",
            )
            .first()
        )
        if author_still_member or not caller_is_admin:
            raise HTTPException(
                status_code=403,
                detail="Solo el autor puede eliminar este recuerdo dentro de la Órbita.",
            )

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
    user: User = Depends(get_current_user),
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
            "orbit_blend": None,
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
            curr = e.moneda if e.moneda in VALID_CURRENCIES else "PEN"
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

    # Compute Spotify-Blend-style Orbit Blend insights when space is a shared Órbita
    orbit_blend = None
    if space_id.startswith("orbit_"):
        orbit_row = db.query(Orbit).filter(Orbit.id == space_id).first()
        if orbit_row:
            member_pairs = (
                db.query(OrbitMember, User)
                .join(User, User.id == OrbitMember.user_id)
                .filter(OrbitMember.orbit_id == space_id)
                .order_by(OrbitMember.joined_at.asc(), OrbitMember.id.asc())
                .all()
            )

            def _photo_count_for(raw_foto: str) -> int:
                s = (raw_foto or "").strip()
                if not s:
                    return 0
                if s.startswith("["):
                    try:
                        arr = json.loads(s)
                        return len(arr) if isinstance(arr, list) else 1
                    except Exception:
                        return 1
                return 1

            member_stats_map: dict[str, dict] = {}
            for _m, u in member_pairs:
                first_name = (u.display_name or "Usuario").strip().split(" ")[0]
                member_stats_map[u.id] = {
                    "user_id": u.id,
                    "display_name": u.display_name,
                    "first_name": first_name,
                    "avatar": u.avatar or "",
                    "avatar_color": u.avatar_color or "#F2B84B",
                    "count": 0,
                    "scores": [],
                    "dorus_count": 0,
                    "photos_count": 0,
                    "photo_memories_count": 0,
                    "note_chars": 0,
                    "cat_counts": defaultdict(int),
                    "cat_icons": {},
                }

            for e in filtered:
                aid = e.author_user_id
                if aid and aid in member_stats_map:
                    st = member_stats_map[aid]
                    st["count"] += 1
                    st["scores"].append(float(e.puntaje or 0))
                    if float(e.puntaje or 0) >= 9.0:
                        st["dorus_count"] += 1
                    pc = _photo_count_for(e.foto or "")
                    st["photos_count"] += pc
                    if pc > 0:
                        st["photo_memories_count"] += 1
                    st["note_chars"] += len((e.comentarios or "").strip())
                    cname = e.category.name if e.category else "Recuerdos"
                    st["cat_counts"][cname] += 1
                    st["cat_icons"][cname] = e.category.icon if e.category else "sparkles"

            total_attributed = sum(st["count"] for st in member_stats_map.values())
            members_summary = []
            for st in member_stats_map.values():
                cnt = st["count"]
                avg_s = round(sum(st["scores"]) / cnt, 2) if cnt > 0 else 0.0
                top_cat = None
                top_cat_icon = "sparkles"
                if st["cat_counts"]:
                    top_cat = max(st["cat_counts"].items(), key=lambda x: x[1])[0]
                    top_cat_icon = st["cat_icons"].get(top_cat, "sparkles")
                share_pct = (
                    round((cnt / total_attributed) * 100)
                    if total_attributed > 0 and cnt > 0
                    else 0
                )
                members_summary.append(
                    {
                        "user_id": st["user_id"],
                        "display_name": st["display_name"],
                        "first_name": st["first_name"],
                        "avatar": st["avatar"],
                        "avatar_color": st["avatar_color"],
                        "count": cnt,
                        "share_pct": share_pct,
                        "avg_score": avg_s,
                        "dorus_count": st["dorus_count"],
                        "photos_count": st["photos_count"],
                        "photo_memories_count": st["photo_memories_count"],
                        "avg_note_len": round(st["note_chars"] / cnt) if cnt > 0 else 0,
                        "top_category": top_cat,
                        "top_category_icon": top_cat_icon,
                    }
                )

            active_members = [m for m in members_summary if m["count"] > 0]
            # Normalize active share percentages so visual balance bar always totals 100%
            if active_members:
                pct_sum = sum(m["share_pct"] for m in active_members)
                if pct_sum != 100:
                    active_members[0]["share_pct"] = max(
                        1, active_members[0]["share_pct"] + (100 - pct_sum)
                    )

            # Editorial Contrast ("El Contraste de Criterio") when >= 2 active contributors
            contrast = None
            if len(active_members) >= 2:
                sorted_by_avg = sorted(active_members, key=lambda m: m["avg_score"])
                strictest = sorted_by_avg[0]
                warmest = sorted_by_avg[-1]
                diff = round(warmest["avg_score"] - strictest["avg_score"], 2)
                if diff < 0.25:
                    contrast = {
                        "kind": "sync",
                        "headline": "Misma sintonía",
                        "detail": f"{strictest['first_name']} ({strictest['avg_score']:.1f}) y {warmest['first_name']} ({warmest['avg_score']:.1f}) califican en la misma frecuencia.",
                        "strictest": strictest,
                        "warmest": warmest,
                    }
                else:
                    contrast = {
                        "kind": "contrast",
                        "headline": "Contraste de criterio",
                        "detail": f"{strictest['first_name']} es el crítico exigente ({strictest['avg_score']:.1f}) · {warmest['first_name']} disfruta más el viaje ({warmest['avg_score']:.1f}).",
                        "strictest": strictest,
                        "warmest": warmest,
                    }

            # Up to 4 positive Orbit Role Awards (only active contributors)
            blend_awards = []
            if active_members:
                # 1. Cazador de Dorus (or Mejor Ojo if 0 Dorus)
                doru_winner = max(
                    active_members, key=lambda m: (m["dorus_count"], m["avg_score"])
                )
                if doru_winner["dorus_count"] > 0:
                    blend_awards.append(
                        {
                            "id": "cazador_dorus",
                            "role": "Cazador de Dorus",
                            "icon": "sparkles",
                            "accent": "gold",
                            "metric": f"{doru_winner['dorus_count']} {'Doru' if doru_winner['dorus_count'] == 1 else 'Dorus'}",
                            "winner": doru_winner,
                        }
                    )
                else:
                    blend_awards.append(
                        {
                            "id": "mejor_ojo",
                            "role": "Mejor ojo del periodo",
                            "icon": "star",
                            "accent": "gold",
                            "metric": f"Prom. {doru_winner['avg_score']:.1f}/10",
                            "winner": doru_winner,
                        }
                    )

                # 2. El Fotógrafo
                photo_winner = max(
                    active_members,
                    key=lambda m: (m["photos_count"], m["photo_memories_count"]),
                )
                if photo_winner["photos_count"] > 0:
                    blend_awards.append(
                        {
                            "id": "fotografo",
                            "role": "El Fotógrafo",
                            "icon": "camera",
                            "accent": "coral",
                            "metric": f"{photo_winner['photos_count']} {'foto' if photo_winner['photos_count'] == 1 else 'fotos'}",
                            "winner": photo_winner,
                        }
                    )

                # 3. El Cronista
                chronicler = max(active_members, key=lambda m: m["avg_note_len"])
                if chronicler["avg_note_len"] >= 10:
                    blend_awards.append(
                        {
                            "id": "cronista",
                            "role": "El Cronista",
                            "icon": "pen",
                            "accent": "indigo",
                            "metric": "Historias con detalle",
                            "winner": chronicler,
                        }
                    )

                # 4. Motor de la Órbita
                motor = max(active_members, key=lambda m: (m["count"], m["avg_score"]))
                blend_awards.append(
                    {
                        "id": "motor",
                        "role": "Motor de la Órbita",
                        "icon": "flame",
                        "accent": "gold",
                        "metric": f"{motor['count']} {'recuerdo' if motor['count'] == 1 else 'recuerdos'}",
                        "winner": motor,
                    }
                )

            orbit_blend = {
                "orbit_id": orbit_row.id,
                "orbit_name": orbit_row.name,
                "orbit_type": orbit_row.orbit_type,
                "is_couple": orbit_row.orbit_type == "pareja" or len(members_summary) <= 2,
                "total_members": len(members_summary),
                "active_count": len(active_members),
                "members": members_summary[:8],
                "active_members": active_members[:8],
                "contrast": contrast,
                "awards": blend_awards[:4],
            }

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
        "orbit_blend": orbit_blend,
        "badges": unlocked_badges,
        "locked_badges": locked_badges,
        "total_badges_catalog": len(unlocked_badges) + len(locked_badges),
        "doru_of_period": _serialize_experience(doru_of_period, user.id) if doru_of_period else None,
        "doru_items": [_serialize_experience(e, user.id) for e in doru_items[:12]],
        "para_repetir": [_serialize_experience(e, user.id) for e in para_repetir],
        "top_items": [_serialize_experience(e, user.id) for e in filtered[:5]],
        "photo_memories": [_serialize_experience(e, user.id) for e in photo_items[:16]],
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
    user: User = Depends(get_current_user),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    if space_id.startswith("orbit_"):
        membership = (
            db.query(OrbitMember)
            .filter(OrbitMember.orbit_id == space_id, OrbitMember.user_id == user.id)
            .first()
        )
        if not membership or membership.role != "admin":
            raise HTTPException(
                status_code=403,
                detail="Solo el administrador puede importar un respaldo Excel en esta Órbita.",
            )
    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xls")):
        raise HTTPException(status_code=400, detail="Por favor sube un archivo Excel (.xlsx).")
    content = await file.read()
    try:
        cat_count, exp_count = import_excel_into_db(
            db,
            content,
            space_id=space_id,
            replace_existing=True,
            author_user_id=user.id,
            author_name=user.display_name,
        )
        _invalidate_space_cache(space_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"No se pudo importar el Excel: {exc}")
    return {
        "imported": True,
        "categories": cat_count,
        "experiences": exp_count,
        "message": f"Importación exitosa: {cat_count} categorías y {exp_count} experiencias guardadas.",
    }


# ==============================================================================
# WISHLIST ("POR VIVIR")
# ==============================================================================


def _serialize_wishlist(item: WishlistItem) -> WishlistOut:
    return WishlistOut(
        id=item.id,
        nombre=item.nombre,
        categoria=item.categoria or "Restaurantes & Gastronomía",
        category_icon=item.category_icon or pick_category_icon(item.categoria or ""),
        direccion=item.direccion or "",
        lat=item.lat,
        lon=item.lon,
        rango_costo=item.rango_costo or "$$",
        nota=item.nota or "",
        url_ref=item.url_ref or "",
        added_by_user_id=item.added_by_user_id,
        added_by_name=item.added_by_name or "",
        created_at=item.created_at or "",
    )


@app.get("/api/wishlist", response_model=list[WishlistOut])
def list_wishlist(
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(WishlistItem)
        .filter(WishlistItem.space_id == space_id)
        .order_by(WishlistItem.created_at.desc())
        .all()
    )
    return [_serialize_wishlist(r) for r in rows]


@app.post("/api/wishlist", response_model=WishlistOut, status_code=201)
def create_wishlist_item(
    payload: WishlistCreate,
    user: User = Depends(get_current_user),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    item = WishlistItem(
        id=f"wish-{uuid.uuid4().hex[:8]}",
        space_id=space_id,
        nombre=payload.nombre.strip(),
        categoria=payload.categoria.strip() or "Restaurantes & Gastronomía",
        category_icon=(payload.category_icon or pick_category_icon(payload.categoria))[:24],
        direccion=payload.direccion.strip(),
        lat=payload.lat,
        lon=payload.lon,
        rango_costo=payload.rango_costo.strip() or "$$",
        nota=payload.nota.strip(),
        url_ref=payload.url_ref.strip(),
        added_by_user_id=user.id,
        added_by_name=user.display_name,
        created_at=utc_now_iso(),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _serialize_wishlist(item)


@app.delete("/api/wishlist/{item_id}")
def delete_wishlist_item(
    item_id: str,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    row = (
        db.query(WishlistItem)
        .filter(WishlistItem.id == item_id, WishlistItem.space_id == space_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Elemento no encontrado en Por Vivir.")
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": item_id}


# ==============================================================================
# BLIND ORBIT DUELS ("CALIFICACIÓN CIEGA / DUELO DE PUNTAJES")
# ==============================================================================


def _serialize_duel(db: Session, duel: OrbitDuel, viewer_user_id: str) -> DuelOut:
    votes = (
        db.query(OrbitDuelVote)
        .filter(OrbitDuelVote.duel_id == duel.id)
        .order_by(OrbitDuelVote.voted_at.asc(), OrbitDuelVote.id.asc())
        .all()
    )
    member_count = (
        db.query(func.count(OrbitMember.id))
        .filter(OrbitMember.orbit_id == duel.space_id)
        .scalar()
        or 2
    )
    is_revealed = duel.status == "revealed"
    my_voted = any(v.user_id == viewer_user_id for v in votes)

    votes_out: list[DuelVoteOut] = []
    for v in votes:
        is_me = v.user_id == viewer_user_id
        # True blind scoring: hide other members' score & comment until revealed!
        can_see = is_revealed or is_me
        votes_out.append(
            DuelVoteOut(
                user_id=v.user_id,
                display_name=v.display_name or "Integrante",
                avatar=v.avatar or "",
                avatar_color=v.avatar_color or "#F2B84B",
                puntaje=round(float(v.puntaje), 1) if can_see else None,
                comentario=(v.comentario or "") if can_see else "",
                has_voted=True,
                is_me=is_me,
            )
        )

    avg_score: Optional[float] = None
    sync_pct: Optional[int] = None
    if is_revealed and votes:
        scores = [float(v.puntaje) for v in votes]
        avg_score = round(sum(scores) / len(scores), 1)
        if len(scores) >= 2:
            spread = max(scores) - min(scores)
            sync_pct = int(max(0, min(100, round(100 - spread * 14))))
        else:
            sync_pct = 100

    return DuelOut(
        id=duel.id,
        nombre=duel.nombre,
        categoria=duel.categoria or "Restaurantes & Gastronomía",
        category_icon=duel.category_icon or pick_category_icon(duel.categoria or ""),
        direccion=duel.direccion or "",
        status="revealed" if is_revealed else "open",
        created_by_name=duel.created_by_name or "",
        created_at=duel.created_at or "",
        revealed_at=duel.revealed_at or "",
        my_voted=my_voted,
        votes_count=len(votes),
        expected_voters=max(2, int(member_count)),
        can_reveal_early=(not is_revealed and len(votes) >= 2),
        avg_score=avg_score,
        sync_pct=sync_pct,
        votes=votes_out,
    )


@app.get("/api/duels", response_model=list[DuelOut])
def list_duels(
    user: User = Depends(get_current_user),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    if not space_id.startswith("orbit_"):
        return []
    rows = (
        db.query(OrbitDuel)
        .filter(OrbitDuel.space_id == space_id)
        .order_by(OrbitDuel.created_at.desc())
        .limit(20)
        .all()
    )
    return [_serialize_duel(db, d, user.id) for d in rows]


@app.post("/api/duels", response_model=DuelOut, status_code=201)
def create_duel(
    payload: DuelCreate,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    if not space_id.startswith("orbit_"):
        raise HTTPException(
            status_code=400,
            detail="Los Duelos de Puntajes solo están disponibles dentro de una Órbita compartida.",
        )

    duel_id = f"duel-{uuid.uuid4().hex[:8]}"
    now_iso = utc_now_iso()
    duel = OrbitDuel(
        id=duel_id,
        space_id=space_id,
        nombre=payload.nombre.strip(),
        categoria=payload.categoria.strip() or "Restaurantes & Gastronomía",
        category_icon=(payload.category_icon or pick_category_icon(payload.categoria))[:24],
        direccion=payload.direccion.strip(),
        status="open",
        created_by_user_id=user.id,
        created_by_name=user.display_name,
        created_at=now_iso,
        revealed_at="",
    )
    db.add(duel)
    db.flush()
    db.add(
        OrbitDuelVote(
            duel_id=duel_id,
            user_id=user.id,
            display_name=user.display_name,
            avatar=user.avatar or "",
            avatar_color=user.avatar_color or "#F2B84B",
            puntaje=round(float(payload.my_puntaje), 1),
            comentario=payload.my_comentario.strip(),
            voted_at=now_iso,
        )
    )
    db.commit()
    db.refresh(duel)
    background_tasks.add_task(
        send_duel_push_task,
        SessionLocal,
        space_id,
        duel.id,
        duel.nombre,
        user.id,
        user.display_name,
        "created",
    )
    return _serialize_duel(db, duel, user.id)


@app.post("/api/duels/{duel_id}/vote", response_model=DuelOut)
def vote_duel(
    duel_id: str,
    payload: DuelVoteRequest,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    duel = (
        db.query(OrbitDuel)
        .filter(OrbitDuel.id == duel_id, OrbitDuel.space_id == space_id)
        .first()
    )
    if not duel:
        raise HTTPException(status_code=404, detail="Duelo no encontrado.")

    existing = (
        db.query(OrbitDuelVote)
        .filter(OrbitDuelVote.duel_id == duel.id, OrbitDuelVote.user_id == user.id)
        .first()
    )
    now_iso = utc_now_iso()
    if existing:
        if duel.status == "revealed":
            raise HTTPException(status_code=400, detail="Este duelo ya fue revelado.")
        existing.puntaje = round(float(payload.puntaje), 1)
        existing.comentario = payload.comentario.strip()
        existing.voted_at = now_iso
    else:
        db.add(
            OrbitDuelVote(
                duel_id=duel.id,
                user_id=user.id,
                display_name=user.display_name,
                avatar=user.avatar or "",
                avatar_color=user.avatar_color or "#F2B84B",
                puntaje=round(float(payload.puntaje), 1),
                comentario=payload.comentario.strip(),
                voted_at=now_iso,
            )
        )
    db.flush()

    total_votes = (
        db.query(func.count(OrbitDuelVote.id))
        .filter(OrbitDuelVote.duel_id == duel.id)
        .scalar()
        or 0
    )
    member_count = (
        db.query(func.count(OrbitMember.id))
        .filter(OrbitMember.orbit_id == space_id)
        .scalar()
        or 2
    )
    just_revealed = False
    if total_votes >= max(2, int(member_count)):
        if duel.status != "revealed":
            just_revealed = True
        duel.status = "revealed"
        duel.revealed_at = now_iso

    db.commit()
    db.refresh(duel)
    if just_revealed:
        background_tasks.add_task(
            send_duel_push_task,
            SessionLocal,
            space_id,
            duel.id,
            duel.nombre,
            user.id,
            user.display_name,
            "revealed",
        )
    return _serialize_duel(db, duel, user.id)


@app.post("/api/duels/{duel_id}/reveal", response_model=DuelOut)
def reveal_duel_early(
    duel_id: str,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    """
    Allows an Orbit with 3+ members to reveal a Sincronía once at least 2 participants
    have voted (so groups never stay blocked waiting for members who didn't attend).
    """
    duel = (
        db.query(OrbitDuel)
        .filter(OrbitDuel.id == duel_id, OrbitDuel.space_id == space_id)
        .first()
    )
    if not duel:
        raise HTTPException(status_code=404, detail="Sincronía no encontrada.")

    total_votes = (
        db.query(func.count(OrbitDuelVote.id))
        .filter(OrbitDuelVote.duel_id == duel.id)
        .scalar()
        or 0
    )
    if total_votes < 2:
        raise HTTPException(
            status_code=400,
            detail="Se necesitan al menos 2 votos para revelar la Sincronía.",
        )

    just_revealed = False
    if duel.status != "revealed":
        duel.status = "revealed"
        duel.revealed_at = utc_now_iso()
        just_revealed = True
        db.commit()
        db.refresh(duel)

    if just_revealed:
        background_tasks.add_task(
            send_duel_push_task,
            SessionLocal,
            space_id,
            duel.id,
            duel.nombre,
            user.id,
            user.display_name,
            "revealed",
        )
    return _serialize_duel(db, duel, user.id)


@app.delete("/api/duels/{duel_id}")
def delete_duel(
    duel_id: str,
    space_id: str = Depends(verify_access),
    db: Session = Depends(get_db),
):
    duel = (
        db.query(OrbitDuel)
        .filter(OrbitDuel.id == duel_id, OrbitDuel.space_id == space_id)
        .first()
    )
    if not duel:
        raise HTTPException(status_code=404, detail="Duelo no encontrado.")
    db.delete(duel)
    db.commit()
    return {"deleted": True, "id": duel_id}


# ==============================================================================
# BETA FEEDBACK & BUG REPORTS
# ==============================================================================


@app.post("/api/feedback", status_code=201)
def submit_feedback(
    payload: FeedbackCreate,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_rate_limit("feedback", user.id, limit=12, window_seconds=900)
    report = FeedbackReport(
        id=f"fb-{uuid.uuid4().hex[:8]}",
        user_id=user.id,
        user_email=user.email,
        user_name=user.display_name,
        category=payload.category,
        message=payload.message.strip(),
        screenshot=(payload.screenshot or "").strip(),
        app_lang=(payload.app_lang or "es")[:16],
        timezone=(payload.timezone or "")[:64],
        user_agent=(payload.user_agent or request.headers.get("user-agent") or "")[:250],
        created_at=utc_now_iso(),
    )
    db.add(report)
    db.commit()
    return {"ok": True, "id": report.id}


@app.get("/api/feedback")
def list_my_feedback(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(FeedbackReport)
        .filter(FeedbackReport.user_id == user.id)
        .order_by(FeedbackReport.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        {
            "id": r.id,
            "category": r.category,
            "message": r.message,
            "app_lang": r.app_lang,
            "timezone": r.timezone,
            "created_at": r.created_at,
        }
        for r in rows
    ]
