import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Response

from app.config import get_settings
from app.models import User

# "share": unlocks one password-protected share link (the subject is the link id).
TokenType = Literal["access", "refresh", "share"]

ACCESS_COOKIE = "mf_access"
REFRESH_COOKIE = "mf_refresh"

SHARE_UNLOCK_LIFETIME = timedelta(hours=12)

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_token(user_id: uuid.UUID, token_type: TokenType, version: int = 0) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    if token_type == "access":
        lifetime = timedelta(minutes=settings.access_token_minutes)
    elif token_type == "share":
        lifetime = SHARE_UNLOCK_LIFETIME
    else:
        lifetime = timedelta(days=settings.refresh_token_days)
    payload = {
        "sub": str(user_id),
        "type": token_type,
        "iat": now,
        "exp": now + lifetime,
        "jti": uuid.uuid4().hex,
        "ver": version,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def token_claims(token: str, expected_type: TokenType) -> tuple[uuid.UUID, int] | None:
    """The subject id and token version if the token is valid and of the expected type."""
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        return None
    if payload.get("type") != expected_type:
        return None
    try:
        subject = uuid.UUID(str(payload.get("sub")))
        version = int(payload.get("ver", 0))
    except (ValueError, TypeError):
        return None
    return subject, version


def decode_token(token: str, expected_type: TokenType) -> uuid.UUID | None:
    """Return the subject id if the token is valid and of the expected type, else None."""
    claims = token_claims(token, expected_type)
    return claims[0] if claims else None


def set_auth_cookies(response: Response, user: User) -> None:
    settings = get_settings()
    common = {"httponly": True, "secure": settings.cookie_secure, "samesite": "lax"}
    response.set_cookie(
        ACCESS_COOKIE,
        create_token(user.id, "access", user.token_version),
        max_age=settings.access_token_minutes * 60,
        path="/api",
        **common,  # type: ignore[arg-type]
    )
    response.set_cookie(
        REFRESH_COOKIE,
        create_token(user.id, "refresh", user.token_version),
        max_age=settings.refresh_token_days * 86400,
        path="/api/auth",
        **common,  # type: ignore[arg-type]
    )
