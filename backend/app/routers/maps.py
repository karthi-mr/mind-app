"""Maps: list, create (blank or from a template), get, update, duplicate, trash and delete."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Response
from sqlalchemy import Select, func, or_, select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Folder, Map, TopicSearch, User
from app.routers.templates import template_sheets
from app.schemas.maps import EmptyTrashOut, MapCreate, MapOut, MapSort, MapUpdate, MapView
from app.services import map_ops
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


async def _check_folder(session: DbSession, folder_id: uuid.UUID | None, user: User) -> None:
    if folder_id is None:
        return
    folder = await session.get(Folder, folder_id)
    if folder is None or folder.user_id != user.id:
        raise ApiError(404, "not_found", "Folder not found")


@router.get("", response_model=list[MapOut])
async def list_maps(
    user: CurrentUser,
    session: DbSession,
    storage: Storage,
    view: MapView = "active",
    q: str | None = None,
    folder_id: uuid.UUID | None = None,
    sort: MapSort = "updated_desc",
) -> list[Map]:
    if view == "trash":
        # Trash is emptied lazily: maps deleted more than 30 days ago go for good here.
        await map_ops.purge_expired_trash(session, storage, user.id)
        await session.commit()
    stmt = select(Map).where(Map.user_id == user.id, Map.is_template.is_(False))
    stmt = _apply_view(stmt, view)
    if folder_id is not None:
        stmt = stmt.where(Map.folder_id == folder_id)
    if q and q.strip():
        stmt = _apply_query(stmt, q)
    stmt = stmt.order_by(_SORTS[sort], Map.id)
    return list((await session.scalars(stmt)).all())


@router.post("", response_model=MapOut, status_code=201)
async def create_map(body: MapCreate, user: CurrentUser, session: DbSession) -> Map:
    await _check_folder(session, body.folder_id, user)
    title = body.title.strip()
    if body.template_id is not None:
        sheets = await template_sheets(session, body.template_id, user)
    else:
        sheets = [{"title": "Sheet 1", "content": blank_sheet_content(title)}]
    created = await map_ops.new_map(session, user.id, title, body.folder_id, sheets)
    await session.commit()
    await session.refresh(created)
    return created


@router.get("/{map_id}", response_model=MapOut)
async def get_map(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Map:
    return await owned(session, map_id, user)


@router.patch("/{map_id}", response_model=MapOut)
async def update_map(
    map_id: uuid.UUID, body: MapUpdate, user: CurrentUser, session: DbSession
) -> Map:
    found = await owned(session, map_id, user)
    if body.title is not None:
        found.title = body.title.strip()
    if body.is_starred is not None:
        found.is_starred = body.is_starred
    if "folder_id" in body.model_fields_set:
        await _check_folder(session, body.folder_id, user)
        found.folder_id = body.folder_id
    if body.archived is not None:
        found.archived_at = map_ops.now() if body.archived else None
    await session.commit()
    await session.refresh(found)
    return found


@router.post("/{map_id}/duplicate", response_model=MapOut, status_code=201)
async def duplicate_map(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Map:
    source = await owned(session, map_id, user)
    sheets = [
        {"title": s.title, "content": s.content} for s in await map_ops.sheets_of(session, map_id)
    ]
    title = f"Copy of {source.title}"[:300]
    created = await map_ops.new_map(session, user.id, title, source.folder_id, sheets)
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
