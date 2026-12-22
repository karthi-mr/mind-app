"""Who may open a map: its owner, a member it was shared with (editor or viewer), or, for a
map in a team's space, any member of that team (as an editor)."""

import uuid
from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import ApiError
from app.models import Map, MapMember, Sheet, TeamMember, User

Role = Literal["owner", "editor", "viewer"]

# SQL: true when the user (:user_id) can open map `m`. Use with the `m` alias for maps.
CAN_OPEN_SQL = """(
    m.user_id = :user_id
    or exists (select 1 from map_members mm_ where mm_.map_id = m.id and mm_.user_id = :user_id)
    or exists (select 1 from team_members tm_
               where m.team_id is not null and tm_.team_id = m.team_id
                 and tm_.user_id = :user_id)
)"""

# SQL: true when the user (:user_id) can change map `m`.
CAN_EDIT_SQL = """(
    m.user_id = :user_id
    or exists (select 1 from map_members mm_ where mm_.map_id = m.id and mm_.user_id = :user_id
               and mm_.role = 'editor')
    or exists (select 1 from team_members tm_
               where m.team_id is not null and tm_.team_id = m.team_id
                 and tm_.user_id = :user_id)
)"""

# SQL: (map_id, user_id) for everyone who can open each map.
MAP_PEOPLE_SQL = """
    select id as map_id, user_id from maps
    union
    select map_id, user_id from map_members
    union
    select m.id as map_id, tm.user_id from maps m join team_members tm on tm.team_id = m.team_id
"""


async def team_role(session: AsyncSession, team_id: uuid.UUID, user_id: uuid.UUID) -> str | None:
    """ "owner", "member", or None when the user isn't in the team."""
    member = await session.get(TeamMember, (team_id, user_id))
    return member.role if member else None


async def map_access(
    session: AsyncSession, map_id: uuid.UUID, user: User, *, edit: bool = False
) -> tuple[Map, Role]:
    """The map and the user's role on it; 404 when they can't see it, 403 for a viewer's edit."""
    found = await session.get(Map, map_id)
    if found is None:
        raise ApiError(404, "not_found", "Map not found")
    if found.user_id == user.id:
        return found, "owner"
    hidden = found.deleted_at is not None or found.is_template
    if (
        not hidden
        and found.team_id is not None
        and await team_role(session, found.team_id, user.id) is not None
    ):
        return found, "editor"
    member = await session.get(MapMember, (map_id, user.id))
    if member is None or hidden:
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


async def map_people(session: AsyncSession, target: Map) -> set[uuid.UUID]:
    """Everyone who can open the map: owner, members, and the team's members."""
    people = {target.user_id}
    people.update(
        (
            await session.scalars(select(MapMember.user_id).where(MapMember.map_id == target.id))
        ).all()
    )
    if target.team_id is not None:
        people.update(
            (
                await session.scalars(
                    select(TeamMember.user_id).where(TeamMember.team_id == target.team_id)
                )
            ).all()
        )
    return people
