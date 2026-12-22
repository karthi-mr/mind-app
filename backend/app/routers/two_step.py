"""Turning two-step sign-in on and off. Signing in with a code is in auth.py."""

from datetime import datetime

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import User
from app.services import map_ops, two_step
from app.services.rate_limit import limit_auth
from app.services.security import set_auth_cookies, verify_password

router = APIRouter(prefix="/auth/two-step", tags=["auth"])


class StatusOut(BaseModel):
    enabled_at: datetime | None
    recovery_codes_left: int


class PasswordOnlyIn(BaseModel):
    password: str = Field(min_length=1, max_length=200)


class CodeIn(BaseModel):
    code: str = Field(min_length=1, max_length=20)


class PasswordAndCodeIn(PasswordOnlyIn, CodeIn):
    pass


class SetupOut(BaseModel):
    secret: str
    # An otpauth:// link as a QR code image, for the authenticator app to scan.
    qr: str


class RecoveryCodesOut(BaseModel):
    recovery_codes: list[str]


def _check_password(user: User, password: str) -> None:
    if not verify_password(user.password_hash, password):
        raise ApiError(403, "wrong_password", "Your password is incorrect")


async def _lock(session: DbSession, user: User) -> None:
    """One request at a time per account, so a code can't be used twice at once."""
    await session.refresh(user, with_for_update=True)


@router.get("", response_model=StatusOut)
async def status(user: CurrentUser) -> StatusOut:
    return StatusOut(
        enabled_at=user.totp_enabled_at,
        recovery_codes_left=len(user.recovery_codes) if user.two_step else 0,
    )


@router.post("/setup", response_model=SetupOut, dependencies=[Depends(limit_auth)])
async def setup(
    body: PasswordOnlyIn, user: CurrentUser, response: Response, session: DbSession
) -> SetupOut:
    """A new secret for the authenticator app. Nothing changes until `enable` gets a code."""
    _check_password(user, body.password)
    await _lock(session, user)
    if user.two_step:
        raise ApiError(409, "already_on", "Two-step sign-in is already on")
    user.totp_secret = two_step.new_secret()
    user.totp_last_step = 0
    await session.commit()
    response.headers["Cache-Control"] = "no-store"
    return SetupOut(
        secret=user.totp_secret,
        qr=two_step.qr_data_uri(two_step.otpauth_uri(user.totp_secret, user.email)),
    )


@router.post("/enable", response_model=RecoveryCodesOut, dependencies=[Depends(limit_auth)])
async def enable(
    body: CodeIn, user: CurrentUser, response: Response, session: DbSession
) -> RecoveryCodesOut:
    """Turn it on, once a code shows the app is set up. Every other session is signed out."""
    await _lock(session, user)
    if user.two_step:
        raise ApiError(409, "already_on", "Two-step sign-in is already on")
    if user.totp_secret is None:
        raise ApiError(409, "not_set_up", "Start the setup again")
    two_step.require_code(user, body.code)
    codes, user.recovery_codes = two_step.new_recovery_codes()
    user.totp_enabled_at = map_ops.now()
    user.token_version += 1
    await session.commit()
    set_auth_cookies(response, user)
    response.headers["Cache-Control"] = "no-store"
    return RecoveryCodesOut(recovery_codes=codes)


@router.post("/recovery-codes", response_model=RecoveryCodesOut, dependencies=[Depends(limit_auth)])
async def replace_recovery_codes(
    body: PasswordAndCodeIn, user: CurrentUser, response: Response, session: DbSession
) -> RecoveryCodesOut:
    """New recovery codes; the old ones stop working."""
    _check_password(user, body.password)
    await _lock(session, user)
    if not user.two_step:
        raise ApiError(409, "not_on", "Two-step sign-in is off")
    two_step.require_code(user, body.code)
    codes, user.recovery_codes = two_step.new_recovery_codes()
    await session.commit()
    response.headers["Cache-Control"] = "no-store"
    return RecoveryCodesOut(recovery_codes=codes)


@router.post("/disable", status_code=204, dependencies=[Depends(limit_auth)])
async def disable(body: PasswordAndCodeIn, user: CurrentUser, session: DbSession) -> Response:
    _check_password(user, body.password)
    await _lock(session, user)
    if user.two_step:
        two_step.require_code(user, body.code)
        two_step.turn_off(user)
        await session.commit()
    return Response(status_code=204)
