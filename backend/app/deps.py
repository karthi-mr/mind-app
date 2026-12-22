from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.errors import ApiError
from app.models import User
from app.services.security import token_claims

ACCESS_COOKIE = "mf_access"
REFRESH_COOKIE = "mf_refresh"

DbSession = Annotated[AsyncSession, Depends(get_session)]


async def get_current_user(request: Request, session: DbSession) -> User:
    token = request.cookies.get(ACCESS_COOKIE)
    claims = token_claims(token, "access") if token else None
    if claims is None:
        raise ApiError(401, "unauthorized", "Not signed in")
    user = await session.get(User, claims[0])
    # A token from before a password change or "sign out everywhere" no longer counts, and
    # neither does a disabled account's.
    if user is None or claims[1] != user.token_version or user.disabled_at is not None:
        raise ApiError(401, "unauthorized", "Not signed in")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def get_admin(user: CurrentUser) -> User:
    if not user.is_admin:
        raise ApiError(403, "forbidden", "Only administrators can do that")
    return user


AdminUser = Annotated[User, Depends(get_admin)]
