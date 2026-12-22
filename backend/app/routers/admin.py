"""Administration for whoever runs the server: accounts, storage, disabling an account.

The first account on a new server is its administrator; `make admin EMAIL=…` makes (or with
REVOKE=1 unmakes) others. Administrators see each account's totals, never its maps.
"""

import asyncio
import uuid
from datetime import datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import func, or_, select

from app.config import get_settings
from app.deps import AdminUser, DbSession
from app.errors import ApiError
from app.models import Attachment, Map, Team, User
from app.services import backups, map_ops

router = APIRouter(prefix="/admin", tags=["admin"])


class StatsOut(BaseModel):
    users: int
    disabled_users: int
    admins: int
    maps: int
    maps_in_trash: int
    teams: int
    storage_bytes: int


class AdminUserOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    created_at: datetime
    is_admin: bool
    disabled_at: datetime | None
    map_count: int
    storage_bytes: int
    last_edited_at: datetime | None


class AdminUserPatch(BaseModel):
    disabled: bool | None = None
    is_admin: bool | None = None


@router.get("/stats", response_model=StatsOut)
async def stats(_: AdminUser, session: DbSession) -> StatsOut:
    async def count(stmt: object) -> int:
        return int(await session.scalar(stmt) or 0)  # type: ignore[call-overload]

    return StatsOut(
        users=await count(select(func.count()).select_from(User)),
        disabled_users=await count(
            select(func.count()).select_from(User).where(User.disabled_at.is_not(None))
        ),
        admins=await count(select(func.count()).select_from(User).where(User.is_admin)),
        maps=await count(
            select(func.count()).select_from(Map).where(Map.deleted_at.is_(None), ~Map.is_template)
        ),
        maps_in_trash=await count(
            select(func.count()).select_from(Map).where(Map.deleted_at.is_not(None))
        ),
        teams=await count(select(func.count()).select_from(Team)),
        storage_bytes=await count(select(func.coalesce(func.sum(Attachment.size), 0))),
    )


class BackupOut(BaseModel):
    name: str
    created_at: datetime
    # The database dump and the uploaded files together.
    size: int


class BackupsOut(BaseModel):
    enabled: bool
    every_hours: int
    keep: int
    # No good backup for two whole intervals (or never): something needs a look.
    overdue: bool
    last_error: str | None
    items: list[BackupOut]


@router.get("/backups", response_model=BackupsOut)
async def list_backups(_: AdminUser) -> BackupsOut:
    settings = get_settings()
    state = await asyncio.to_thread(backups.read, settings.backup_dir)
    enabled = settings.backup_every_hours > 0
    newest = state.items[0].created_at if state.items else None
    limit = timedelta(hours=2 * settings.backup_every_hours)
    return BackupsOut(
        enabled=enabled,
        every_hours=settings.backup_every_hours,
        keep=settings.backup_keep,
        overdue=enabled and (newest is None or map_ops.now() - newest > limit),
        last_error=state.last_error,
        items=[BackupOut(name=b.name, created_at=b.created_at, size=b.size) for b in state.items],
    )


@router.get("/users", response_model=list[AdminUserOut])
async def list_users(
    _: AdminUser,
    session: DbSession,
    q: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
) -> list[AdminUserOut]:
    maps = (
        select(
            Map.user_id,
            func.count().label("n"),
            func.max(Map.updated_at).label("last"),
        )
        .where(Map.deleted_at.is_(None), ~Map.is_template)
        .group_by(Map.user_id)
        .subquery()
    )
    files = (
        select(Attachment.user_id, func.sum(Attachment.size).label("bytes"))
        .group_by(Attachment.user_id)
        .subquery()
    )
    stmt = (
        select(User, maps.c.n, maps.c.last, files.c.bytes)
        .outerjoin(maps, maps.c.user_id == User.id)
        .outerjoin(files, files.c.user_id == User.id)
    )
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(
            or_(func.lower(User.email).like(like), func.lower(User.display_name).like(like))
        )
    rows = await session.execute(stmt.order_by(User.created_at).limit(limit))
    return [
        AdminUserOut(
            id=u.id,
            email=u.email,
            display_name=u.display_name,
            created_at=u.created_at,
            is_admin=u.is_admin,
            disabled_at=u.disabled_at,
            map_count=int(n or 0),
            storage_bytes=int(b or 0),
            last_edited_at=last,
        )
        for u, n, last, b in rows.all()
    ]


@router.patch("/users/{user_id}", response_model=AdminUserOut)
async def update_user(
    user_id: uuid.UUID, body: AdminUserPatch, admin: AdminUser, session: DbSession
) -> AdminUserOut:
    if user_id == admin.id:
        raise ApiError(
            409, "self", "You can't change your own account here; ask another administrator"
        )
    target = await session.get(User, user_id)
    if target is None:
        raise ApiError(404, "not_found", "Account not found")
    if body.disabled is not None:
        if body.disabled and target.disabled_at is None:
            target.disabled_at = map_ops.now()
            target.token_version += 1  # signed out everywhere, at once
        elif not body.disabled:
            target.disabled_at = None
    if body.is_admin is not None:
        target.is_admin = body.is_admin
    await session.commit()
    return next(u for u in await list_users(admin, session, q=target.email) if u.id == target.id)
