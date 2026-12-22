"""Passkeys: adding and removing them in Settings, and signing in with one."""

import json
import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from webauthn import options_to_json

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Passkey, User
from app.schemas.auth import UserOut
from app.services import map_ops
from app.services import passkeys as service
from app.services.rate_limit import limit_auth
from app.services.security import set_auth_cookies, verify_password

router = APIRouter(prefix="/auth/passkeys", tags=["auth"])

MAX_PASSKEYS = 20


class PasskeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    created_at: datetime
    last_used_at: datetime | None


class OptionsOut(BaseModel):
    """What to pass to the browser's passkey API, and a key naming this attempt."""

    key: str
    options: dict[str, Any]


class AddStartIn(BaseModel):
    password: str = Field(min_length=1, max_length=200)


class FinishIn(BaseModel):
    key: str = Field(min_length=1, max_length=100)
    credential: dict[str, Any]


class AddFinishIn(FinishIn):
    name: str = Field(default="Passkey", min_length=1, max_length=80)


async def _mine(session: DbSession, user: User) -> list[Passkey]:
    rows = await session.scalars(
        select(Passkey).where(Passkey.user_id == user.id).order_by(Passkey.created_at)
    )
    return list(rows.all())


@router.get("", response_model=list[PasskeyOut])
async def list_passkeys(user: CurrentUser, session: DbSession) -> list[Passkey]:
    return await _mine(session, user)


@router.post("/add/start", response_model=OptionsOut, dependencies=[Depends(limit_auth)])
async def add_start(
    body: AddStartIn, request: Request, user: CurrentUser, session: DbSession
) -> OptionsOut:
    """Asks for the password, so a session left open can't be given a way back in."""
    if not verify_password(user.password_hash, body.password):
        raise ApiError(403, "wrong_password", "Your password is incorrect")
    existing = await _mine(session, user)
    if len(existing) >= MAX_PASSKEYS:
        raise ApiError(409, "too_many", f"You can have up to {MAX_PASSKEYS} passkeys")
    key, challenge = service.challenges.issue(f"add:{user.id}")
    options = service.registration_options(service.site_of(request), user, existing, challenge)
    return OptionsOut(key=key, options=json.loads(options_to_json(options)))


@router.post("/add/finish", response_model=PasskeyOut, status_code=201)
async def add_finish(
    body: AddFinishIn, request: Request, user: CurrentUser, session: DbSession
) -> Passkey:
    challenge = service.challenges.take(body.key, f"add:{user.id}")
    checked = service.check_registration(service.site_of(request), body.credential, challenge)
    row = Passkey(
        user_id=user.id,
        name=body.name.strip() or "Passkey",
        credential_id=checked.credential_id,
        public_key=checked.credential_public_key,
        sign_count=checked.sign_count,
    )
    session.add(row)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise ApiError(409, "already_added", "That passkey is already added") from exc
    await session.refresh(row)
    return row


@router.delete("/{passkey_id}", status_code=204)
async def remove_passkey(passkey_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Response:
    row = await session.get(Passkey, passkey_id)
    if row is None or row.user_id != user.id:
        raise ApiError(404, "not_found", "Passkey not found")
    await session.delete(row)
    await session.commit()
    return Response(status_code=204)


@router.post("/login/start", response_model=OptionsOut, dependencies=[Depends(limit_auth)])
async def login_start(request: Request) -> OptionsOut:
    key, challenge = service.challenges.issue("login")
    options = service.login_options(service.site_of(request), challenge)
    return OptionsOut(key=key, options=json.loads(options_to_json(options)))


@router.post("/login/finish", response_model=UserOut, dependencies=[Depends(limit_auth)])
async def login_finish(
    body: FinishIn, request: Request, response: Response, session: DbSession
) -> User:
    challenge = service.challenges.take(body.key, "login")
    row = await session.scalar(
        select(Passkey)
        .where(Passkey.credential_id == service.credential_id(body.credential))
        .with_for_update()
    )
    if row is None:
        raise ApiError(401, "passkey_failed", "That passkey isn't set up here any more")
    row.sign_count = service.check_login(service.site_of(request), row, body.credential, challenge)
    user = await session.get(User, row.user_id)
    assert user is not None
    if user.disabled_at is not None:
        raise ApiError(403, "account_disabled", "This account is disabled. Ask the administrator.")
    row.last_used_at = map_ops.now()
    await session.commit()
    await session.refresh(user)
    set_auth_cookies(response, user)
    return user
