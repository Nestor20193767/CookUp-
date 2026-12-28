"""
Pydantic v2 Schemas for CookUp REST API.
Strict validation for ratings, dates, names, currency/amount, solo attendee, and photo data.
"""

from datetime import date
from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


CurrencyCode = Literal["PEN", "USD"]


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
    quien_fue: str = Field(default="", max_length=120)
    rango_costo: str = Field(default="$$", max_length=16)
    monto: Optional[float] = Field(default=None, ge=0.0, le=10000000.0)
    moneda: CurrencyCode = Field(default="PEN")
    volveria: str = Field(default="¡Sin duda!", max_length=40)
    etiquetas: str = Field(default="", max_length=300)
    foto: str = Field(default="", max_length=3000000)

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
    pass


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
    quien_fue: Optional[str] = Field(default=None, max_length=120)
    rango_costo: Optional[str] = Field(default=None, max_length=16)
    monto: Optional[float] = Field(default=None, ge=0.0, le=10000000.0)
    moneda: Optional[CurrencyCode] = None
    volveria: Optional[str] = Field(default=None, max_length=40)
    etiquetas: Optional[str] = Field(default=None, max_length=300)
    foto: Optional[str] = Field(default=None, max_length=3000000)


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
    fecha_registro: str


class AuthVerifyRequest(BaseModel):
    code: str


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
