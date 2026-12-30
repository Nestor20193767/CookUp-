"""
Pydantic v2 Schemas for CookUp REST API.
Strict validation for ratings, dates, names, currency/amount, solo attendee, and photo data.
"""

from datetime import date
from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


CurrencyCode = Literal["PEN", "USD", "COP", "MXN", "ARS"]


class SpaceSettingsOut(BaseModel):
    currency: CurrencyCode = "PEN"
    notify_memories: bool = True
    notify_achievements: bool = True
    notify_wrapped: bool = True


class SpaceSettingsUpdate(BaseModel):
    currency: Optional[CurrencyCode] = None
    notify_memories: Optional[bool] = None
    notify_achievements: Optional[bool] = None
    notify_wrapped: Optional[bool] = None


class NotificationItemOut(BaseModel):
    id: int
    kind: str
    title: str
    body: str
    experience_id: Optional[str] = None
    deep_link: str
    score: Optional[float] = None
    is_read: bool = False
    created_at: str


class CategoryCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    icon: str = Field(default="✨", max_length=16)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("El nombre de la categoría no puede estar vacío.")
        return clean


class CategoryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=60)
    icon: Optional[str] = Field(default=None, max_length=16)

    @field_validator("name")
    @classmethod
    def strip_optional_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = v.strip()
        if not clean:
            raise ValueError("El nombre de la categoría no puede estar vacío.")
        return clean


class CategoryOut(BaseModel):
    id: int
    name: str
    icon: str
    count: int = 0
    avg_score: float = 0.0


class ExperienceBase(BaseModel):
    category_id: int
    nombre: str = Field(..., min_length=1, max_length=180)
    puntaje: float = Field(..., ge=1.0, le=10.0)
    fecha: str = Field(default_factory=lambda: date.today().strftime("%Y-%m-%d"))
    direccion: str = Field(default="", max_length=250)
    lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lon: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    razon_especial: str = Field(default="Casual / Salida cotidiana", max_length=120)
    comentarios: str = Field(default="", max_length=3000)
    compania: str = Field(default="En Pareja", max_length=80)
    quien_fue: str = Field(default="", max_length=240)
    rango_costo: str = Field(default="$$", max_length=16)
    monto: Optional[float] = Field(default=None, ge=0.0, le=10000000.0)
    moneda: CurrencyCode = Field(default="PEN")
    volveria: str = Field(default="¡Sin duda!", max_length=40)
    etiquetas: str = Field(default="", max_length=300)
    foto: str = Field(default="", max_length=6000000)

    @field_validator("nombre")
    @classmethod
    def clean_nombre(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("El nombre es obligatorio.")
        return clean

    @field_validator("fecha")
    @classmethod
    def validate_fecha(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            return date.today().strftime("%Y-%m-%d")
        date.fromisoformat(clean[:10])
        return clean[:10]

    @field_validator("puntaje")
    @classmethod
    def round_puntaje(cls, v: float) -> float:
        return round(float(v), 1)

    @field_validator("monto")
    @classmethod
    def round_monto(cls, v: Optional[float]) -> Optional[float]:
        if v is None:
            return None
        return round(float(v), 2)


class ExperienceCreate(ExperienceBase):
    target_spaces: Optional[list[str]] = None


class ExperienceUpdate(BaseModel):
    category_id: Optional[int] = None
    nombre: Optional[str] = Field(default=None, min_length=1, max_length=180)
    puntaje: Optional[float] = Field(default=None, ge=1.0, le=10.0)
    fecha: Optional[str] = None
    direccion: Optional[str] = Field(default=None, max_length=250)
    lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lon: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    razon_especial: Optional[str] = Field(default=None, max_length=120)
    comentarios: Optional[str] = Field(default=None, max_length=3000)
    compania: Optional[str] = Field(default=None, max_length=80)
    quien_fue: Optional[str] = Field(default=None, max_length=240)
    rango_costo: Optional[str] = Field(default=None, max_length=16)
    monto: Optional[float] = Field(default=None, ge=0.0, le=10000000.0)
    moneda: Optional[CurrencyCode] = None
    volveria: Optional[str] = Field(default=None, max_length=40)
    etiquetas: Optional[str] = Field(default=None, max_length=300)
    foto: Optional[str] = Field(default=None, max_length=6000000)

    @field_validator("nombre")
    @classmethod
    def clean_optional_nombre(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = v.strip()
        if not clean:
            raise ValueError("El nombre no puede estar vacío.")
        return clean

    @field_validator("fecha")
    @classmethod
    def validate_optional_fecha(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = v.strip()
        if not clean:
            return None
        date.fromisoformat(clean[:10])
        return clean[:10]


class ExperienceOut(BaseModel):
    id: str
    category_id: int
    categoria: str
    category_icon: str
    nombre: str
    puntaje: float
    fecha: str
    direccion: str
    lat: Optional[float] = None
    lon: Optional[float] = None
    razon_especial: str
    comentarios: str
    compania: str
    quien_fue: str
    rango_costo: str
    monto: Optional[float] = None
    moneda: str
    volveria: str
    etiquetas: str
    foto: str
    author_user_id: Optional[str] = None
    author_name: str = ""
    can_edit: bool = True
    fecha_registro: str


class AuthVerifyRequest(BaseModel):
    code: str


OrbitType = Literal["pareja", "amigos", "familia", "trabajo", "otro"]


class AuthRegisterRequest(BaseModel):
    display_name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=180)
    password: str = Field(..., min_length=6, max_length=128)
    accepted_terms: bool = False
    default_currency: Optional[CurrencyCode] = None

    @field_validator("display_name")
    @classmethod
    def clean_display_name(cls, v: str) -> str:
        clean = v.strip()
        if len(clean) < 2:
            raise ValueError("Ingresa un nombre visible de al menos 2 caracteres.")
        return clean

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        clean = v.strip().lower()
        if "@" not in clean or "." not in clean.split("@")[-1]:
            raise ValueError("Ingresa un correo electrónico válido.")
        return clean


class AuthLoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=180)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def clean_login_email(cls, v: str) -> str:
        return v.strip().lower()


class UserProfileUpdate(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    avatar: Optional[str] = Field(default=None, max_length=800000)
    avatar_color: Optional[str] = Field(default=None, max_length=16)
    onboarding_done: Optional[bool] = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=6, max_length=128)


class DeleteAccountRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=128)
    confirm_text: str = Field(default="")


class UserProfileOut(BaseModel):
    id: str
    email: str
    display_name: str
    avatar: str
    avatar_color: str
    personal_space_id: str
    onboarding_done: bool
    created_at: str


class OrbitMemberOut(BaseModel):
    user_id: str
    display_name: str
    avatar: str
    avatar_color: str
    role: str
    joined_at: str


class OrbitOut(BaseModel):
    id: str
    name: str
    orbit_type: OrbitType
    icon: str
    invite_code: str
    invite_code_formatted: str
    role: str
    is_admin: bool
    members: list[OrbitMemberOut]
    member_count: int
    created_at: str


class OrbitCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    orbit_type: OrbitType = "pareja"
    icon: Optional[str] = Field(default=None, max_length=24)

    @field_validator("name")
    @classmethod
    def clean_orbit_name(cls, v: str) -> str:
        clean = v.strip()
        if len(clean) < 2:
            raise ValueError("Escribe un nombre para la Órbita.")
        return clean


class OrbitUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    orbit_type: Optional[OrbitType] = None
    icon: Optional[str] = Field(default=None, max_length=24)


class OrbitJoinRequest(BaseModel):
    code: str = Field(..., min_length=4, max_length=16)


class ClaimLegacyRequest(BaseModel):
    orbit_name: str = Field(default="Nuestra Órbita", min_length=2, max_length=80)
    pin: Optional[str] = Field(default=None, max_length=32)


class PushSubscribeRequest(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=700)
    p256dh: str = Field(..., min_length=10, max_length=255)
    auth: str = Field(..., min_length=8, max_length=128)
    user_agent: str = Field(default="", max_length=250)
    previous_endpoint: Optional[str] = Field(default=None, max_length=700)
    device_id: Optional[str] = Field(default=None, max_length=64)


class PushUnsubscribeRequest(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=700)


class PushDeviceOut(BaseModel):
    id: int
    label: str
    created_at: str
    is_current: bool = False


class PushPublicKeyOut(BaseModel):
    public_key: str
    subscribed_count: int = 0
    enabled: bool = True
    devices: list[PushDeviceOut] = Field(default_factory=list)


# ==============================================================================
# WISHLIST ("POR VIVIR") & BLIND ORBIT DUELS ("DUELO DE PUNTAJES")
# ==============================================================================


class WishlistCreate(BaseModel):
    nombre: str = Field(..., min_length=1, max_length=180)
    categoria: str = Field(default="Restaurantes & Gastronomía", max_length=80)
    category_icon: str = Field(default="utensils", max_length=24)
    direccion: str = Field(default="", max_length=250)
    lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lon: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    rango_costo: str = Field(default="$$", max_length=16)
    nota: str = Field(default="", max_length=600)
    url_ref: str = Field(default="", max_length=400)

    @field_validator("nombre")
    @classmethod
    def clean_wish_nombre(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Escribe el nombre del lugar o plan.")
        return clean


class WishlistOut(BaseModel):
    id: str
    nombre: str
    categoria: str
    category_icon: str
    direccion: str
    lat: Optional[float] = None
    lon: Optional[float] = None
    rango_costo: str
    nota: str
    url_ref: str
    added_by_user_id: Optional[str] = None
    added_by_name: str = ""
    created_at: str


class DuelCreate(BaseModel):
    nombre: str = Field(..., min_length=1, max_length=180)
    categoria: str = Field(default="Restaurantes & Gastronomía", max_length=80)
    category_icon: str = Field(default="utensils", max_length=24)
    direccion: str = Field(default="", max_length=250)
    my_puntaje: float = Field(..., ge=1.0, le=10.0)
    my_comentario: str = Field(default="", max_length=600)

    @field_validator("nombre")
    @classmethod
    def clean_duel_nombre(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Escribe el nombre del lugar para el duelo.")
        return clean


class DuelVoteRequest(BaseModel):
    puntaje: float = Field(..., ge=1.0, le=10.0)
    comentario: str = Field(default="", max_length=600)


class DuelVoteOut(BaseModel):
    user_id: str
    display_name: str
    avatar: str
    avatar_color: str
    puntaje: Optional[float] = None
    comentario: str = ""
    has_voted: bool = True
    is_me: bool = False


class DuelOut(BaseModel):
    id: str
    nombre: str
    categoria: str
    category_icon: str
    direccion: str
    status: Literal["open", "revealed"]
    created_by_name: str
    created_at: str
    revealed_at: str = ""
    my_voted: bool = False
    votes_count: int = 0
    expected_voters: int = 2
    can_reveal_early: bool = False
    avg_score: Optional[float] = None
    sync_pct: Optional[int] = None
    votes: list[DuelVoteOut] = Field(default_factory=list)


class FeedbackCreate(BaseModel):
    category: Literal["idea", "bug", "account"] = "idea"
    message: str = Field(..., min_length=4, max_length=2500)
    screenshot: Optional[str] = Field(default=None, max_length=1500000)
    app_lang: Optional[str] = Field(default="es", max_length=16)
    timezone: Optional[str] = Field(default="", max_length=64)
    user_agent: Optional[str] = Field(default="", max_length=500)

    @field_validator("message")
    @classmethod
    def clean_feedback_msg(cls, v: str) -> str:
        clean = v.strip()
        if len(clean) < 4:
            raise ValueError("Cuéntanos un poco más (mínimo 4 caracteres).")
        return clean
