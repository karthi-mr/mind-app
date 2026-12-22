from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select

from app.config import get_settings
from app.deps import ACCESS_COOKIE, REFRESH_COOKIE, CurrentUser, DbSession
from app.errors import ApiError
from app.models import User
from app.schemas.auth import (
    DeleteAccountIn,
    LoginIn,
    PasswordIn,
    PreferencesIn,
    ProfileIn,
    RegisterIn,
    UserOut,
)
from app.services import account, map_ops
from app.services.rate_limit import limit_auth
from app.services.security import create_token, hash_password, token_claims, verify_password
from app.storage import StorageBackend, get_storage

router = APIRouter(prefix="/auth", tags=["auth"])

Storage = Annotated[StorageBackend, Depends(get_storage)]


def _set_auth_cookies(response: Response, user: User) -> None:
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


@router.post(
    "/register", response_model=UserOut, status_code=201, dependencies=[Depends(limit_auth)]
)
async def register(body: RegisterIn, response: Response, session: DbSession) -> User:
    email = body.email.lower()
    existing = await session.scalar(select(User).where(func.lower(User.email) == email))
    if existing is not None:
        raise ApiError(409, "email_taken", "An account with this email already exists")
    # The very first account on a new server runs it.
    first = await session.scalar(select(func.count()).select_from(User)) == 0
    user = User(
        email=email,
        password_hash=hash_password(body.password),
        display_name=body.display_name.strip(),
        is_admin=first,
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
    if user.disabled_at is not None:
        raise ApiError(403, "account_disabled", "This account is disabled. Ask the administrator.")
    _set_auth_cookies(response, user)
    return user


@router.post("/refresh", response_model=UserOut, dependencies=[Depends(limit_auth)])
async def refresh(request: Request, response: Response, session: DbSession) -> User:
    token = request.cookies.get(REFRESH_COOKIE)
    claims = token_claims(token, "refresh") if token else None
    user = await session.get(User, claims[0]) if claims else None
    if (
        user is None
        or claims is None
        or claims[1] != user.token_version
        or user.disabled_at is not None
    ):
        raise ApiError(401, "unauthorized", "Session expired")
    _set_auth_cookies(response, user)
    return user


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/api")
    response.delete_cookie(REFRESH_COOKIE, path="/api/auth")


@router.post("/logout", status_code=204)
async def logout(response: Response) -> Response:
    _clear_auth_cookies(response)
    response.status_code = 204
    return response


@router.post("/logout-all", status_code=204)
async def logout_everywhere(user: CurrentUser, response: Response, session: DbSession) -> Response:
    """Sign out on every device, this one included."""
    user.token_version += 1
    await session.commit()
    _clear_auth_cookies(response)
    response.status_code = 204
    return response


@router.patch("/me", response_model=UserOut, dependencies=[Depends(limit_auth)])
async def update_profile(body: ProfileIn, user: CurrentUser, session: DbSession) -> User:
    if body.display_name is not None:
        user.display_name = body.display_name.strip()
    if body.email is not None and body.email.lower() != user.email:
        if not body.current_password or not verify_password(
            user.password_hash, body.current_password
        ):
            raise ApiError(403, "wrong_password", "Enter your current password to change email")
        email = body.email.lower()
        taken = await session.scalar(select(User).where(func.lower(User.email) == email))
        if taken is not None:
            raise ApiError(409, "email_taken", "An account with this email already exists")
        user.email = email
    await session.commit()
    await session.refresh(user)
    return user


@router.patch("/preferences", response_model=UserOut)
async def update_preferences(body: PreferencesIn, user: CurrentUser, session: DbSession) -> User:
    """Change appearance or reminder settings; fields left out keep their value."""
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    user.preferences = {**(user.preferences or {}), **changes}
    await session.commit()
    await session.refresh(user)
    return user


@router.post("/password", response_model=UserOut, dependencies=[Depends(limit_auth)])
async def change_password(
    body: PasswordIn, user: CurrentUser, response: Response, session: DbSession
) -> User:
    """Change the password; every other session is signed out, this one stays in."""
    if not verify_password(user.password_hash, body.current_password):
        raise ApiError(403, "wrong_password", "Your current password is incorrect")
    user.password_hash = hash_password(body.new_password)
    user.token_version += 1
    await session.commit()
    await session.refresh(user)
    _set_auth_cookies(response, user)
    return user


@router.post("/delete", status_code=204, dependencies=[Depends(limit_auth)])
async def delete_account(
    body: DeleteAccountIn,
    user: CurrentUser,
    response: Response,
    session: DbSession,
    storage: Storage,
) -> Response:
    """Delete the account and everything in it, for good."""
    if not verify_password(user.password_hash, body.password):
        raise ApiError(403, "wrong_password", "Your password is incorrect")
    await account.delete_account(session, storage, user)
    _clear_auth_cookies(response)
    response.status_code = 204
    return response


@router.get("/export")
async def export_everything(user: CurrentUser, session: DbSession, storage: Storage) -> Response:
    """Every map (as MindForge JSON, which imports back) and every uploaded file, in a zip."""
    data = await account.export_zip(session, storage, user)
    stamp = map_ops.now().strftime("%Y-%m-%d")
    return Response(
        data,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="mindforge-export-{stamp}.zip"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser) -> User:
    return user
