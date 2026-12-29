"""
CookUp SQLAlchemy Models (Azure SQL + SQLite compatible)
Uses Unicode / UnicodeText columns so accents & emojis persist cleanly in Azure SQL NVARCHAR.
Designed with space_id so scaling from 2 users (couple) to public multi-tenant is seamless.
"""

from datetime import datetime, timezone
from sqlalchemy import Column, Float, ForeignKey, Index, Integer, Unicode, UnicodeText
from sqlalchemy.orm import relationship

from backend.database import Base


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


class User(Base):
    __tablename__ = "users"

    id = Column(Unicode(36), primary_key=True)
    email = Column(Unicode(180), nullable=False, unique=True, index=True)
    password_hash = Column(Unicode(255), nullable=False)
    display_name = Column(Unicode(80), nullable=False)
    avatar = Column(UnicodeText, nullable=False, default="")
    avatar_color = Column(Unicode(16), nullable=False, default="#F2B84B")
    onboarding_done = Column(Integer, nullable=False, default=0)
    accepted_terms_at = Column(Unicode(32), nullable=False, default=utc_now_iso)
    created_at = Column(Unicode(32), nullable=False, default=utc_now_iso)


class Orbit(Base):
    __tablename__ = "orbits"

    id = Column(Unicode(64), primary_key=True)  # Matches space_id (e.g. orbit_xxxxxxxx)
    name = Column(Unicode(80), nullable=False)
    orbit_type = Column(Unicode(24), nullable=False, default="pareja")  # pareja|amigos|familia|trabajo|otro
    icon = Column(Unicode(24), nullable=False, default="heart")
    invite_code = Column(Unicode(12), nullable=False, unique=True, index=True)
    created_by = Column(Unicode(36), nullable=True)
    created_at = Column(Unicode(32), nullable=False, default=utc_now_iso)

    members = relationship(
        "OrbitMember",
        back_populates="orbit",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class OrbitMember(Base):
    __tablename__ = "orbit_members"

    id = Column(Integer, primary_key=True, autoincrement=True)
    orbit_id = Column(
        Unicode(64),
        ForeignKey("orbits.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(
        Unicode(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role = Column(Unicode(16), nullable=False, default="member")  # admin | member
    joined_at = Column(Unicode(32), nullable=False, default=utc_now_iso)

    orbit = relationship("Orbit", back_populates="members")
    user = relationship("User")

    __table_args__ = (
        Index("ix_orbit_member_unique", "orbit_id", "user_id", unique=True),
    )


class SpaceSetting(Base):
    __tablename__ = "space_settings"

    space_id = Column(Unicode(64), primary_key=True, default="default")
    currency = Column(Unicode(8), nullable=False, default="PEN")  # 'PEN' (S/) or 'USD' ($)
    vapid_public_key = Column(Unicode(255), nullable=False, default="")
    vapid_private_key = Column(UnicodeText, nullable=False, default="")
    notify_memories = Column(Integer, nullable=False, default=1)
    notify_achievements = Column(Integer, nullable=False, default=1)
    notify_wrapped = Column(Integer, nullable=False, default=1)
    updated_at = Column(Unicode(32), nullable=False, default=utc_now_iso)


class NotificationEvent(Base):
    __tablename__ = "notification_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    space_id = Column(Unicode(64), nullable=False, default="default", index=True)
    user_id = Column(Unicode(36), nullable=True, index=True)
    kind = Column(Unicode(32), nullable=False, default="recuerdo")  # doru | recuerdo | achievement | wrapped | nostalgia
    title = Column(Unicode(180), nullable=False)
    body = Column(Unicode(400), nullable=False, default="")
    experience_id = Column(Unicode(32), nullable=True)
    deep_link = Column(Unicode(180), nullable=False, default="/")
    score = Column(Float, nullable=True)
    is_read = Column(Integer, nullable=False, default=0)
    dedup_key = Column(Unicode(120), nullable=False, default="")
    created_at = Column(Unicode(32), nullable=False, default=utc_now_iso)

    __table_args__ = (
        Index("ix_notif_space_created", "space_id", "created_at"),
    )


class PushSubscription(Base):
    __tablename__ = "push_subscriptions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    space_id = Column(Unicode(64), nullable=False, default="default", index=True)
    user_id = Column(Unicode(36), nullable=True, index=True)
    endpoint = Column(Unicode(700), nullable=False)
    p256dh = Column(Unicode(255), nullable=False)
    auth = Column(Unicode(128), nullable=False)
    user_agent = Column(Unicode(250), nullable=False, default="")
    created_at = Column(Unicode(32), nullable=False, default=utc_now_iso)

    __table_args__ = (
        Index("ix_push_sub_space_endpoint", "space_id", "endpoint", unique=True),
    )


class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, autoincrement=True)
    space_id = Column(Unicode(64), nullable=False, default="default", index=True)
    name = Column(Unicode(80), nullable=False)
    icon = Column(Unicode(16), nullable=False, default="✨")
    created_at = Column(Unicode(32), nullable=False, default=utc_now_iso)

    experiences = relationship(
        "Experience",
        back_populates="category",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    __table_args__ = (
        Index("ix_categories_space_name", "space_id", "name", unique=True),
    )


class Experience(Base):
    __tablename__ = "experiences"

    id = Column(Unicode(32), primary_key=True)
    space_id = Column(Unicode(64), nullable=False, default="default", index=True)
    category_id = Column(
        Integer,
        ForeignKey("categories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    nombre = Column(Unicode(180), nullable=False)
    puntaje = Column(Float, nullable=False, default=9.0)
    fecha = Column(Unicode(16), nullable=False)  # YYYY-MM-DD
    direccion = Column(Unicode(250), nullable=False, default="")
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)
    razon_especial = Column(Unicode(120), nullable=False, default="Casual / Salida cotidiana")
    comentarios = Column(UnicodeText, nullable=False, default="")
    compania = Column(Unicode(80), nullable=False, default="En Pareja")
    quien_fue = Column(Unicode(120), nullable=False, default="")  # Nombre cuando compania == 'Solo'
    rango_costo = Column(Unicode(16), nullable=False, default="$$")
    monto = Column(Float, nullable=True)
    moneda = Column(Unicode(8), nullable=False, default="PEN")  # 'PEN' or 'USD'
    volveria = Column(Unicode(40), nullable=False, default="¡Sin duda!")
    etiquetas = Column(Unicode(300), nullable=False, default="")
    foto = Column(UnicodeText, nullable=False, default="")  # Compressed data URL or Blob URL
    author_user_id = Column(Unicode(36), nullable=True, index=True)
    author_name = Column(Unicode(80), nullable=False, default="")
    origin_id = Column(Unicode(36), nullable=True, index=True)
    fecha_registro = Column(Unicode(32), nullable=False, default=utc_now_iso)

    category = relationship("Category", back_populates="experiences")

    __table_args__ = (
        Index("ix_experiences_space_score", "space_id", "puntaje"),
        Index("ix_experiences_space_fecha", "space_id", "fecha"),
    )


class WishlistItem(Base):
    __tablename__ = "wishlist_items"

    id = Column(Unicode(36), primary_key=True)
    space_id = Column(Unicode(64), nullable=False, index=True)
    nombre = Column(Unicode(180), nullable=False)
    categoria = Column(Unicode(80), nullable=False, default="Restaurantes & Gastronomía")
    category_icon = Column(Unicode(24), nullable=False, default="utensils")
    direccion = Column(Unicode(250), nullable=False, default="")
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)
    rango_costo = Column(Unicode(16), nullable=False, default="$$")
    nota = Column(UnicodeText, nullable=False, default="")
    url_ref = Column(Unicode(400), nullable=False, default="")
    added_by_user_id = Column(Unicode(36), nullable=True)
    added_by_name = Column(Unicode(80), nullable=False, default="")
    created_at = Column(Unicode(32), nullable=False, default=utc_now_iso)


class OrbitDuel(Base):
    __tablename__ = "orbit_duels"

    id = Column(Unicode(36), primary_key=True)
    space_id = Column(Unicode(64), nullable=False, index=True)
    nombre = Column(Unicode(180), nullable=False)
    categoria = Column(Unicode(80), nullable=False, default="Restaurantes & Gastronomía")
    category_icon = Column(Unicode(24), nullable=False, default="utensils")
    direccion = Column(Unicode(250), nullable=False, default="")
    status = Column(Unicode(16), nullable=False, default="open")  # open | revealed
    created_by_user_id = Column(Unicode(36), nullable=True)
    created_by_name = Column(Unicode(80), nullable=False, default="")
    created_at = Column(Unicode(32), nullable=False, default=utc_now_iso)
    revealed_at = Column(Unicode(32), nullable=False, default="")

    votes = relationship(
        "OrbitDuelVote",
        back_populates="duel",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class OrbitDuelVote(Base):
    __tablename__ = "orbit_duel_votes"

    id = Column(Integer, primary_key=True, autoincrement=True)
    duel_id = Column(
        Unicode(36),
        ForeignKey("orbit_duels.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Unicode(36), nullable=False, index=True)
    display_name = Column(Unicode(80), nullable=False, default="")
    avatar = Column(UnicodeText, nullable=False, default="")
    avatar_color = Column(Unicode(16), nullable=False, default="#F2B84B")
    puntaje = Column(Float, nullable=False)
    comentario = Column(UnicodeText, nullable=False, default="")
    voted_at = Column(Unicode(32), nullable=False, default=utc_now_iso)

    duel = relationship("OrbitDuel", back_populates="votes")

    __table_args__ = (
        Index("ix_duel_vote_unique", "duel_id", "user_id", unique=True),
    )


class FeedbackReport(Base):
    __tablename__ = "feedback_reports"

    id = Column(Unicode(36), primary_key=True)
    user_id = Column(Unicode(36), nullable=True, index=True)
    user_email = Column(Unicode(180), nullable=False, default="")
    user_name = Column(Unicode(80), nullable=False, default="")
    category = Column(Unicode(32), nullable=False, default="idea")  # idea | bug | account
    message = Column(UnicodeText, nullable=False)
    screenshot = Column(UnicodeText, nullable=False, default="")
    app_lang = Column(Unicode(16), nullable=False, default="es")
    timezone = Column(Unicode(64), nullable=False, default="")
    user_agent = Column(Unicode(250), nullable=False, default="")
    created_at = Column(Unicode(32), nullable=False, default=utc_now_iso)
