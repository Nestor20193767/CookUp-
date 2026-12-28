"""
Lightweight, zero-dependency Authentication & Token Utilities for Dorulet API.
- PBKDF2-HMAC-SHA256 password hashing (260k iterations, constant-time verify)
- Stateless HS256 JWT tokens signed with JWT_SECRET (or DB-persisted secret so
  tokens survive Azure Container Apps scale-to-zero restarts seamlessly).
- Human-friendly 6-character Orbit invite code generator (no 0/O/1/I ambiguity).
"""

import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from typing import Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.models import SpaceSetting, utc_now_iso

_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days
_SYSTEM_AUTH_SPACE = "__system_auth__"
_INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_CACHED_JWT_SECRET: Optional[str] = None
_JWT_SECRET_LOCK = threading.Lock()


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    pad = "=" * ((4 - len(data) % 4) % 4)
    return base64.urlsafe_b64decode((data + pad).encode("ascii"))


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 260_000)
    return f"pbkdf2_sha256${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 3 or parts[0] != "pbkdf2_sha256":
        return False
    try:
        salt = bytes.fromhex(parts[1])
        expected = bytes.fromhex(parts[2])
    except ValueError:
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 260_000)
    return hmac.compare_digest(actual, expected)


def get_jwt_secret(db: Session) -> str:
    global _CACHED_JWT_SECRET
    env_secret = os.getenv("JWT_SECRET", "").strip()
    if env_secret:
        return env_secret
    if _CACHED_JWT_SECRET:
        return _CACHED_JWT_SECRET

    with _JWT_SECRET_LOCK:
        if _CACHED_JWT_SECRET:
            return _CACHED_JWT_SECRET

        row = (
            db.query(SpaceSetting)
            .filter(SpaceSetting.space_id == _SYSTEM_AUTH_SPACE)
            .first()
        )
        if row and row.vapid_private_key and len(row.vapid_private_key.strip()) >= 32:
            _CACHED_JWT_SECRET = row.vapid_private_key.strip()
            return _CACHED_JWT_SECRET

        generated = secrets.token_urlsafe(48)
        try:
            if row:
                row.vapid_private_key = generated
                row.updated_at = utc_now_iso()
            else:
                db.add(
                    SpaceSetting(
                        space_id=_SYSTEM_AUTH_SPACE,
                        currency="PEN",
                        vapid_public_key="",
                        vapid_private_key=generated,
                        updated_at=utc_now_iso(),
                    )
                )
            db.commit()
            _CACHED_JWT_SECRET = generated
            return generated
        except IntegrityError:
            db.rollback()
            existing = (
                db.query(SpaceSetting)
                .filter(SpaceSetting.space_id == _SYSTEM_AUTH_SPACE)
                .first()
            )
            if existing and existing.vapid_private_key:
                _CACHED_JWT_SECRET = existing.vapid_private_key.strip()
                return _CACHED_JWT_SECRET
            raise


def create_access_token(user_id: str, email: str, secret: str) -> str:
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user_id,
        "email": email,
        "iat": now,
        "exp": now + _TOKEN_TTL_SECONDS,
    }
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str, secret: str) -> Optional[dict]:
    if not token or token.count(".") != 2:
        return None
    h_b64, p_b64, sig_b64 = token.split(".", 2)
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    try:
        actual_sig = _b64url_decode(sig_b64)
    except Exception:
        return None
    if not hmac.compare_digest(expected_sig, actual_sig):
        return None
    try:
        payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
    except Exception:
        return None
    if not isinstance(payload, dict) or not payload.get("sub"):
        return None
    if int(payload.get("exp", 0)) < int(time.time()):
        return None
    return payload


def generate_invite_code() -> str:
    return "".join(secrets.choice(_INVITE_ALPHABET) for _ in range(6))


def normalize_invite_code(raw: str) -> str:
    return "".join(ch for ch in (raw or "").upper() if ch.isalnum())[:12]


def format_invite_code(code: str) -> str:
    clean = normalize_invite_code(code)
    if len(clean) == 6:
        return f"{clean[:3]}-{clean[3:]}"
    return clean
