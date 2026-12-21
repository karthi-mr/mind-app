from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.errors import ApiError
from app.models import User
from app.services.security import decode_token

ACCESS_COOKIE = "mf_access"
REFRESH_COOKIE = "mf_refresh"

DbSession = Annotated[AsyncSession, Depends(get_session)]


async def get_current_user(request: Request, session: DbSession) -> User:
    token = request.cookies.get(ACCESS_COOKIE)
    user_id = decode_token(token, "access") if token else None
    if user_id is None:
        raise ApiError(401, "unauthorized", "Not signed in")
    user = await session.get(User, user_id)
    if user is None:
        raise ApiError(401, "unauthorized", "Not signed in")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
