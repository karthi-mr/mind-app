"""Maps: list, create blank, get, update meta. The rest of §5 lands in Phase 7."""

import uuid
from typing import Any

from fastapi import APIRouter
from sqlalchemy import Select, select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map, Sheet
from app.schemas.maps import MapCreate, MapOut, MapSort, MapUpdate, MapView
from app.schemas.sheet import SheetContent
from app.services.search_index import reindex_sheet
from app.services.sheet_defaults import blank_sheet_content

router = APIRouter(prefix="/maps", tags=["maps"])

_SORTS: dict[str, Any] = {
    "updated_desc": Map.updated_at.desc(),
    "updated_asc": Map.updated_at.asc(),
    "title_asc": Map.title.asc(),
    "title_desc": Map.title.desc(),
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


@router.get("", response_model=list[MapOut])
async def list_maps(
    user: CurrentUser,
    session: DbSession,
    view: MapView = "active",
    q: str | None = None,
    folder_id: uuid.UUID | None = None,
    sort: MapSort = "updated_desc",
) -> list[Map]:
    stmt = select(Map).where(Map.user_id == user.id, Map.is_template.is_(False))
    stmt = _apply_view(stmt, view)
    if folder_id is not None:
        stmt = stmt.where(Map.folder_id == folder_id)
    if q:
        stmt = stmt.where(Map.title.ilike(f"%{q.strip()}%"))
    stmt = stmt.order_by(_SORTS[sort])
    return list((await session.scalars(stmt)).all())


@router.post("", response_model=MapOut, status_code=201)
async def create_map(body: MapCreate, user: CurrentUser, session: DbSession) -> Map:
    content = blank_sheet_content(body.title.strip())
    new_map = Map(user_id=user.id, title=body.title.strip(), folder_id=body.folder_id)
    sheet = Sheet(title="Sheet 1", position=0, content=content)
    new_map.sheets.append(sheet)
    session.add(new_map)
    await session.flush()
    await reindex_sheet(session, new_map.id, sheet.id, SheetContent.model_validate(content))
    await session.commit()
    await session.refresh(new_map)
    return new_map


@router.get("/{map_id}", response_model=MapOut)
async def get_map(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Map:
    found = await session.get(Map, map_id)
    if found is None or found.user_id != user.id:
        raise ApiError(404, "not_found", "Map not found")
    return found


@router.patch("/{map_id}", response_model=MapOut)
async def update_map(
    map_id: uuid.UUID, body: MapUpdate, user: CurrentUser, session: DbSession
) -> Map:
    found = await get_map(map_id, user, session)
    if body.title is not None:
        found.title = body.title.strip()
    if body.is_starred is not None:
        found.is_starred = body.is_starred
    await session.commit()
    await session.refresh(found)
    return found
