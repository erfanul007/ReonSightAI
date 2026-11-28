"""Session JWTs carried in an HttpOnly cookie (D3)."""

import hashlib
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt

from reonsight.settings import get_settings
from reonsight.vocab import Role

COOKIE = "reonsight_session"
_ALGORITHM = "HS256"


@dataclass(frozen=True)
class Principal:
    role: Role
    user_id: UUID | None = None  # professionals
    site_id: UUID | None = None  # homeowners: their one site
    invitation_id: UUID | None = None


def issue(principal: Principal, expires_at: datetime) -> str:
    claims = {
        "role": principal.role,
        "sub": str(principal.user_id or principal.invitation_id),
        "exp": expires_at,
        "iat": datetime.now(UTC),
    }
    if principal.site_id:
        claims["site"] = str(principal.site_id)
    return jwt.encode(claims, get_settings().auth_secret.get_secret_value(), algorithm=_ALGORITHM)


def professional_expiry() -> datetime:
    return datetime.now(UTC) + timedelta(hours=get_settings().session_hours)


def decode(token: str) -> Principal | None:
    try:
        claims = jwt.decode(
            token,
            get_settings().auth_secret.get_secret_value(),
            algorithms=[_ALGORITHM],
            options={"require": ["exp", "sub", "role"]},
        )
        if claims["role"] == "professional":
            return Principal(role="professional", user_id=UUID(claims["sub"]))
        if claims["role"] == "homeowner":
            return Principal(
                role="homeowner", site_id=UUID(claims["site"]), invitation_id=UUID(claims["sub"])
            )
    except jwt.PyJWTError, KeyError, ValueError:
        return None
    return None


def new_invite_token() -> tuple[str, str]:
    """Returns (token for the link, SHA-256 hash to store)."""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
