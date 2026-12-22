"""Who may open a map: its owner, or a member it was shared with (editor or viewer)."""

import uuid
from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import ApiError
from app.models import Map, MapMember, Sheet, User

Role = Literal["owner", "editor", "viewer"]


async def map_access(
    session: AsyncSession, map_id: uuid.UUID, user: User, *, edit: bool = False
) -> tuple[Map, Role]:
    """The map and the user's role on it; 404 when they can't see it, 403 for a viewer's edit."""
    found = await session.get(Map, map_id)
    if found is None:
        raise ApiError(404, "not_found", "Map not found")
    if found.user_id == user.id:
        return found, "owner"
    member = await session.get(MapMember, (map_id, user.id))
    if member is None or found.deleted_at is not None or found.is_template:
        raise ApiError(404, "not_found", "Map not found")
    role: Role = "editor" if member.role == "editor" else "viewer"
    if edit and role != "editor":
        raise ApiError(403, "read_only", "You can view this map but not change it")
    return found, role


async def sheet_access(
    session: AsyncSession, sheet_id: uuid.UUID, user: User, *, edit: bool = False
) -> tuple[Sheet, Map, Role]:
    sheet = await session.get(Sheet, sheet_id)
    if sheet is None:
        raise ApiError(404, "not_found", "Sheet not found")
    try:
        parent, role = await map_access(session, sheet.map_id, user, edit=edit)
    except ApiError as e:
        if e.status == 404:
            raise ApiError(404, "not_found", "Sheet not found") from e
        raise
    return sheet, parent, role


async def shared_map_ids(session: AsyncSession, user_id: uuid.UUID) -> list[uuid.UUID]:
    rows = await session.scalars(select(MapMember.map_id).where(MapMember.user_id == user_id))
    return list(rows.all())
