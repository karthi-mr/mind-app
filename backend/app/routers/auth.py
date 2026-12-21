from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select

from app.config import get_settings
from app.deps import ACCESS_COOKIE, REFRESH_COOKIE, CurrentUser, DbSession
from app.errors import ApiError
from app.models import User
from app.schemas.auth import LoginIn, RegisterIn, UserOut
from app.services.rate_limit import limit_auth
from app.services.security import create_token, decode_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_auth_cookies(response: Response, user: User) -> None:
    settings = get_settings()
    common = {"httponly": True, "secure": settings.cookie_secure, "samesite": "lax"}
    response.set_cookie(
        ACCESS_COOKIE,
        create_token(user.id, "access"),
        max_age=settings.access_token_minutes * 60,
        path="/api",
        **common,  # type: ignore[arg-type]
    )
    response.set_cookie(
        REFRESH_COOKIE,
        create_token(user.id, "refresh"),
        max_age=settings.refresh_token_days * 86400,
        path="/api/auth",
        **common,  # type: ignore[arg-type]
    )


@router.post(
    "/register", response_model=UserOut, status_code=201, dependencies=[Depends(limit_auth)]
)
async def register(body: RegisterIn, response: Response, session: DbSession) -> User:
    email = body.email.lower()
    existing = await session.scalar(select(User).where(func.lower(User.email) == email))
    if existing is not None:
        raise ApiError(409, "email_taken", "An account with this email already exists")
    user = User(
        email=email,
        password_hash=hash_password(body.password),
        display_name=body.display_name.strip(),
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    _set_auth_cookies(response, user)
    return user


@router.post("/login", response_model=UserOut, dependencies=[Depends(limit_auth)])
async def login(body: LoginIn, response: Response, session: DbSession) -> User:
    user = await session.scalar(select(User).where(func.lower(User.email) == body.email.lower()))
    if user is None or not verify_password(user.password_hash, body.password):
        raise ApiError(401, "invalid_credentials", "Incorrect email or password")
    _set_auth_cookies(response, user)
    return user


@router.post("/refresh", response_model=UserOut, dependencies=[Depends(limit_auth)])
async def refresh(request: Request, response: Response, session: DbSession) -> User:
    token = request.cookies.get(REFRESH_COOKIE)
    user_id = decode_token(token, "refresh") if token else None
    user = await session.get(User, user_id) if user_id else None
    if user is None:
        raise ApiError(401, "unauthorized", "Session expired")
    _set_auth_cookies(response, user)
    return user


@router.post("/logout", status_code=204)
async def logout(response: Response) -> Response:
    response.delete_cookie(ACCESS_COOKIE, path="/api")
    response.delete_cookie(REFRESH_COOKIE, path="/api/auth")
    response.status_code = 204
    return response


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser) -> User:
    return user
