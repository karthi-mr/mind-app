"""Maps: list, create (blank or from a template), get, update, duplicate, trash and delete.

A map lives in its creator's own space, or in a team's space (team_id) where every member of
the team can open and edit it. Personal views (All maps, Starred, Archived) leave team maps
out; they're listed with ?team_id=. Trash shows every map the user made, team maps included.
"""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Response
from sqlalchemy import Select, func, or_, select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Folder, Map, MapMember, TopicSearch, User
from app.routers.templates import template_sheets
from app.schemas.maps import EmptyTrashOut, MapCreate, MapOut, MapSort, MapUpdate, MapView
from app.services import map_ops
from app.services.access import map_access, team_role
from app.services.search_index import like_pattern, prefix_tsquery
from app.services.sheet_defaults import blank_sheet_content
from app.storage import StorageBackend, get_storage

router = APIRouter(prefix="/maps", tags=["maps"])

Storage = Annotated[StorageBackend, Depends(get_storage)]

_SORTS: dict[str, Any] = {
    "updated_desc": Map.updated_at.desc(),
    "updated_asc": Map.updated_at.asc(),
    "title_asc": func.lower(Map.title).asc(),
    "title_desc": func.lower(Map.title).desc(),
    "created_desc": Map.created_at.desc(),
}


def _apply_view(stmt: Select[tuple[Map]], view: MapView) -> Select[tuple[Map]]:
    if view == "trash":
        return stmt.where(Map.deleted_at.is_not(None))
    stmt = stmt.where(Map.deleted_at.is_(None))
    if view == "archived":
        return stmt.where(Map.archived_at.is_not(None))
    stmt = stmt.where(Map.archived_at.is_(None))
    if view == "starred":
        stmt = stmt.where(Map.is_starred.is_(True))
    return stmt


def _apply_query(stmt: Select[tuple[Map]], q: str) -> Select[tuple[Map]]:
    """A map matches on its title or on any of its topics' text."""
    title_match = Map.title.ilike(like_pattern(q))
    tsq = prefix_tsquery(q)
    if tsq is None:
        return stmt.where(title_match)
    topic_maps = select(TopicSearch.map_id).where(
        TopicSearch.text.bool_op("@@")(func.to_tsquery("simple", tsq))
    )
    return stmt.where(or_(title_match, Map.id.in_(topic_maps)))


async def owned(session: DbSession, map_id: uuid.UUID, user: User) -> Map:
    found = await session.get(Map, map_id)
    if found is None or found.user_id != user.id:
        raise ApiError(404, "not_found", "Map not found")
    return found


async def _check_folder(
    session: DbSession, folder_id: uuid.UUID | None, user: User, team_id: uuid.UUID | None = None
) -> None:
    """The folder must be in the same space as the map: the user's own, or the map's team."""
    if folder_id is None:
        return
    folder = await session.get(Folder, folder_id)
    if folder is None or folder.team_id != team_id:
        raise ApiError(404, "not_found", "Folder not found")
    if team_id is None and folder.user_id != user.id:
        raise ApiError(404, "not_found", "Folder not found")


async def _check_team(session: DbSession, team_id: uuid.UUID | None, user: User) -> None:
    if team_id is not None and await team_role(session, team_id, user.id) is None:
        raise ApiError(404, "not_found", "Team not found")


async def _editable(session: DbSession, map_id: uuid.UUID, user: User) -> tuple[Map, bool]:
    """A map the user may rename, file, star or archive: their own, or one in their team.
    The flag says whether they own it."""
    found = await session.get(Map, map_id)
    if found is not None and found.user_id == user.id:
        return found, True
    if (
        found is not None
        and found.team_id is not None
        and found.deleted_at is None
        and not found.is_template
        and await team_role(session, found.team_id, user.id) is not None
    ):
        return found, False
    raise ApiError(404, "not_found", "Map not found")


async def _shared_with(
    session: DbSession, user: User, q: str | None, sort: MapSort
) -> list[MapOut]:
    """Maps other people shared with this user; starring and folders stay the owner's."""
    stmt = (
        select(Map, MapMember.role, User.display_name)
        .join(MapMember, MapMember.map_id == Map.id)
        .join(User, User.id == Map.user_id)
        .where(MapMember.user_id == user.id, Map.deleted_at.is_(None), Map.is_template.is_(False))
    )
    if q and q.strip():
        stmt = stmt.where(Map.title.ilike(like_pattern(q)))
    rows = (await session.execute(stmt.order_by(_SORTS[sort], Map.id))).all()
    return [_as_member(found, role, owner) for found, role, owner in rows]


def _as_member(found: Map, role: str, owner_name: str) -> MapOut:
    out = MapOut.model_validate(found)
    out.role = "editor" if role == "editor" else "viewer"
    out.owner_name = owner_name
    if found.team_id is None:
        # Starring and folders of a shared map are the owner's; a team map's are the team's.
        out.is_starred = False
        out.folder_id = None
    return out


@router.get("", response_model=list[MapOut])
async def list_maps(
    user: CurrentUser,
    session: DbSession,
    storage: Storage,
    view: MapView = "active",
    q: str | None = None,
    folder_id: uuid.UUID | None = None,
    sort: MapSort = "updated_desc",
    team_id: uuid.UUID | None = None,
) -> list[Map] | list[MapOut]:
    if team_id is not None:
        return await _team_maps(session, user, team_id, view, q, folder_id, sort)
    if view == "trash":
        # Trash is emptied lazily: maps deleted more than 30 days ago go for good here.
        await map_ops.purge_expired_trash(session, storage, user.id)
        await session.commit()
    if view == "shared":
        return await _shared_with(session, user, q, sort)
    stmt = select(Map).where(Map.user_id == user.id, Map.is_template.is_(False))
    if view != "trash":
        stmt = stmt.where(Map.team_id.is_(None))
    stmt = _apply_view(stmt, view)
    if folder_id is not None:
        stmt = stmt.where(Map.folder_id == folder_id)
    if q and q.strip():
        stmt = _apply_query(stmt, q)
    stmt = stmt.order_by(_SORTS[sort], Map.id)
    return list((await session.scalars(stmt)).all())


async def _team_maps(
    session: DbSession,
    user: User,
    team_id: uuid.UUID,
    view: MapView,
    q: str | None,
    folder_id: uuid.UUID | None,
    sort: MapSort,
) -> list[MapOut]:
    await _check_team(session, team_id, user)
    stmt = select(Map).where(Map.team_id == team_id, Map.is_template.is_(False))
    stmt = _apply_view(stmt, "archived" if view == "archived" else "active")
    if folder_id is not None:
        stmt = stmt.where(Map.folder_id == folder_id)
    if q and q.strip():
        stmt = _apply_query(stmt, q)
    found = list((await session.scalars(stmt.order_by(_SORTS[sort], Map.id))).all())
    owners = {
        u.id: u.display_name
        for u in (
            await session.scalars(select(User).where(User.id.in_({m.user_id for m in found})))
        ).all()
    }
    out = []
    for m in found:
        item = MapOut.model_validate(m)
        if m.user_id != user.id:
            item.role = "editor"
            item.owner_name = owners.get(m.user_id)
        out.append(item)
    return out


@router.post("", response_model=MapOut, status_code=201)
async def create_map(body: MapCreate, user: CurrentUser, session: DbSession) -> Map:
    await _check_team(session, body.team_id, user)
    await _check_folder(session, body.folder_id, user, body.team_id)
    title = body.title.strip()
    if body.template_id is not None:
        sheets = await template_sheets(session, body.template_id, user)
    else:
        sheets = [{"title": "Sheet 1", "content": blank_sheet_content(title)}]
    created = await map_ops.new_map(session, user.id, title, body.folder_id, sheets)
    created.team_id = body.team_id
    await session.commit()
    await session.refresh(created)
    return created


@router.get("/{map_id}", response_model=MapOut)
async def get_map(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Map | MapOut:
    found, role = await map_access(session, map_id, user)
    if role == "owner":
        return found
    owner = await session.get(User, found.user_id)
    return _as_member(found, role, owner.display_name if owner else "")


@router.patch("/{map_id}", response_model=MapOut)
async def update_map(
    map_id: uuid.UUID, body: MapUpdate, user: CurrentUser, session: DbSession
) -> Map | MapOut:
    found, is_owner = await _editable(session, map_id, user)
    if "team_id" in body.model_fields_set and body.team_id != found.team_id:
        if not is_owner:
            raise ApiError(403, "owner_only", "Only the person who made this map can move it")
        await _check_team(session, body.team_id, user)
        found.team_id = body.team_id
        # Folders belong to one space: a moved map starts at the top of its new one.
        found.folder_id = None
    if body.title is not None:
        found.title = body.title.strip()
    if body.is_starred is not None:
        found.is_starred = body.is_starred
    if "folder_id" in body.model_fields_set:
        await _check_folder(session, body.folder_id, user, found.team_id)
        found.folder_id = body.folder_id
    if body.archived is not None:
        found.archived_at = map_ops.now() if body.archived else None
    await session.commit()
    await session.refresh(found)
    if is_owner:
        return found
    owner = await session.get(User, found.user_id)
    return _as_member(found, "editor", owner.display_name if owner else "")


@router.post("/{map_id}/duplicate", response_model=MapOut, status_code=201)
async def duplicate_map(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Map:
    source, _ = await _editable(session, map_id, user)
    sheets = [
        {"title": s.title, "content": s.content} for s in await map_ops.sheets_of(session, map_id)
    ]
    title = f"Copy of {source.title}"[:300]
    created = await map_ops.new_map(session, user.id, title, source.folder_id, sheets)
    # A copy of a team map stays in the team.
    created.team_id = source.team_id
    await session.commit()
    await session.refresh(created)
    return created


@router.post("/trash/empty", response_model=EmptyTrashOut)
async def empty_trash(user: CurrentUser, session: DbSession, storage: Storage) -> EmptyTrashOut:
    """Delete every map in the trash for good, with their files."""
    return EmptyTrashOut(deleted=await map_ops.empty_trash(session, storage, user.id))


@router.post("/{map_id}/trash", response_model=MapOut)
async def trash_map(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Map:
    found = await owned(session, map_id, user)
    found.deleted_at = map_ops.now()
    await session.commit()
    await session.refresh(found)
    return found


@router.post("/{map_id}/restore", response_model=MapOut)
async def restore_map(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Map:
    found = await owned(session, map_id, user)
    found.deleted_at = None
    await session.commit()
    await session.refresh(found)
    return found


@router.delete("/{map_id}", status_code=204)
async def delete_map(
    map_id: uuid.UUID, user: CurrentUser, session: DbSession, storage: Storage
) -> Response:
    found = await owned(session, map_id, user)
    if found.deleted_at is None:
        raise ApiError(409, "not_in_trash", "Move the map to the trash before deleting it")
    await map_ops.purge_map(session, storage, found)
    await session.commit()
    return Response(status_code=204)
