"""Sheets of a map: list, get, save (with the map's revision), create, rename, reorder,
duplicate and delete. Only saving content checks and bumps the revision: the other changes
don't touch any sheet's content, so they never make an open editor's next save conflict."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Header, Response
from sqlalchemy import select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map, Sheet, User
from app.schemas.sheet import dump_content
from app.schemas.sheets_api import (
    SaveResult,
    SheetCreate,
    SheetOrder,
    SheetOut,
    SheetRename,
    SheetSave,
    SheetSummary,
)
from app.services import changes, map_ops, notify
from app.services.access import map_access, sheet_access
from app.services.live import rooms
from app.services.search_index import reindex_sheet
from app.services.sheet_defaults import blank_sheet_content
from app.services.sheet_migrations import migrate_content

router = APIRouter(tags=["sheets"])


async def owned_map(session: DbSession, map_id: uuid.UUID, user: User) -> Map:
    found = await session.get(Map, map_id)
    if found is None or found.user_id != user.id:
        raise ApiError(404, "not_found", "Map not found")
    return found


async def _sheet(
    session: DbSession, sheet_id: uuid.UUID, user: User, *, edit: bool = False
) -> tuple[Sheet, Map]:
    sheet, parent, _ = await sheet_access(session, sheet_id, user, edit=edit)
    return sheet, parent


async def _map(session: DbSession, map_id: uuid.UUID, user: User, *, edit: bool = False) -> Map:
    return (await map_access(session, map_id, user, edit=edit))[0]


async def _sheets_changed(map_id: uuid.UUID, client: str | None) -> None:
    """Tell others with the map open that its sheets were added, renamed, moved or deleted."""
    await rooms.broadcast(map_id, {"type": "sheets"}, exclude=client)


@router.get("/maps/{map_id}/sheets", response_model=list[SheetSummary])
async def list_sheets(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> list[Sheet]:
    await _map(session, map_id, user)
    stmt = select(Sheet).where(Sheet.map_id == map_id).order_by(Sheet.position)
    return list((await session.scalars(stmt)).all())


@router.get("/sheets/{sheet_id}", response_model=SheetOut)
async def get_sheet(sheet_id: uuid.UUID, user: CurrentUser, session: DbSession) -> SheetOut:
    sheet, parent = await _sheet(session, sheet_id, user)
    return SheetOut(
        id=sheet.id,
        map_id=sheet.map_id,
        title=sheet.title,
        position=sheet.position,
        updated_at=sheet.updated_at,
        revision=parent.revision,
        content=migrate_content(sheet.content),
    )


@router.put("/sheets/{sheet_id}", response_model=SaveResult)
async def save_sheet(
    sheet_id: uuid.UUID,
    body: SheetSave,
    user: CurrentUser,
    session: DbSession,
    live_client: Annotated[str | None, Header(alias="X-Live-Client", max_length=64)] = None,
) -> SaveResult:
    sheet, _ = await _sheet(session, sheet_id, user, edit=True)
    # Lock the map row so two concurrent saves cannot both pass the revision check.
    parent = await session.scalar(
        select(Map)
        .where(Map.id == sheet.map_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    assert parent is not None
    if parent.revision != body.revision:
        raise ApiError(
            409,
            "revision_conflict",
            "This map was changed somewhere else",
            {"currentRevision": parent.revision},
        )
    now = datetime.now(UTC)
    before = sheet.content
    sheet.content = dump_content(body.content)
    await notify.new_mentions(session, parent, sheet.id, before, body.content, user)
    await changes.record(session, parent, sheet.id, user, before, sheet.content, now)
    sheet.updated_at = now
    parent.revision += 1
    parent.updated_at = now
    await reindex_sheet(session, parent.id, sheet.id, body.content)
    await map_ops.auto_version_if_due(session, parent)
    await session.commit()
    await rooms.broadcast(
        parent.id,
        {"type": "saved", "sheetId": str(sheet.id), "revision": parent.revision},
        exclude=live_client,
    )
    return SaveResult(revision=parent.revision, updated_at=now)


def _touch(parent: Map) -> None:
    parent.updated_at = map_ops.now()


async def _renumber(session: DbSession, sheets: list[Sheet]) -> None:
    for i, sheet in enumerate(sheets):
        sheet.position = i
    await session.flush()


@router.post("/maps/{map_id}/sheets", response_model=SheetSummary, status_code=201)
async def create_sheet(
    map_id: uuid.UUID,
    body: SheetCreate,
    user: CurrentUser,
    session: DbSession,
    live_client: Annotated[str | None, Header(alias="X-Live-Client", max_length=64)] = None,
) -> Sheet:
    parent = await _map(session, map_id, user, edit=True)
    existing = await map_ops.sheets_of(session, map_id)
    title = body.title.strip() if body.title else f"Sheet {len(existing) + 1}"
    spec = {"title": title, "content": blank_sheet_content()}
    [sheet] = await map_ops.add_sheets(session, parent, [spec], start=len(existing))
    _touch(parent)
    await session.commit()
    await session.refresh(sheet)
    await _sheets_changed(parent.id, live_client)
    return sheet


@router.patch("/sheets/{sheet_id}", response_model=SheetSummary)
async def rename_sheet(
    sheet_id: uuid.UUID,
    body: SheetRename,
    user: CurrentUser,
    session: DbSession,
    live_client: Annotated[str | None, Header(alias="X-Live-Client", max_length=64)] = None,
) -> Sheet:
    sheet, parent = await _sheet(session, sheet_id, user, edit=True)
    sheet.title = body.title.strip()
    _touch(parent)
    await session.commit()
    await session.refresh(sheet)
    await _sheets_changed(parent.id, live_client)
    return sheet


@router.put("/maps/{map_id}/sheets/order", response_model=list[SheetSummary])
async def reorder_sheets(
    map_id: uuid.UUID,
    body: SheetOrder,
    user: CurrentUser,
    session: DbSession,
    live_client: Annotated[str | None, Header(alias="X-Live-Client", max_length=64)] = None,
) -> list[Sheet]:
    parent = await _map(session, map_id, user, edit=True)
    sheets = {s.id: s for s in await map_ops.sheets_of(session, map_id)}
    if len(body.ids) != len(sheets) or set(body.ids) != set(sheets):
        raise ApiError(422, "invalid_order", "The order must list every sheet of the map once")
    ordered = [sheets[i] for i in body.ids]
    await _renumber(session, ordered)
    _touch(parent)
    await session.commit()
    await _sheets_changed(parent.id, live_client)
    return await map_ops.sheets_of(session, map_id)


@router.post("/sheets/{sheet_id}/duplicate", response_model=SheetSummary, status_code=201)
async def duplicate_sheet(
    sheet_id: uuid.UUID,
    user: CurrentUser,
    session: DbSession,
    live_client: Annotated[str | None, Header(alias="X-Live-Client", max_length=64)] = None,
) -> Sheet:
    source, parent = await _sheet(session, sheet_id, user, edit=True)
    sheets = await map_ops.sheets_of(session, parent.id)
    spec = {"title": f"{source.title} (copy)"[:200], "content": source.content}
    [copy] = await map_ops.add_sheets(session, parent, [spec], start=len(sheets))
    index = next(i for i, s in enumerate(sheets) if s.id == source.id)
    await _renumber(session, [*sheets[: index + 1], copy, *sheets[index + 1 :]])
    _touch(parent)
    await session.commit()
    await session.refresh(copy)
    await _sheets_changed(parent.id, live_client)
    return copy


@router.delete("/sheets/{sheet_id}", status_code=204)
async def delete_sheet(
    sheet_id: uuid.UUID,
    user: CurrentUser,
    session: DbSession,
    live_client: Annotated[str | None, Header(alias="X-Live-Client", max_length=64)] = None,
) -> Response:
    sheet, parent = await _sheet(session, sheet_id, user, edit=True)
    sheets = await map_ops.sheets_of(session, parent.id)
    if len(sheets) == 1:
        raise ApiError(409, "last_sheet", "A map needs at least one sheet")
    # Keep a version first, so a deleted sheet can be brought back from version history.
    label = f"Before deleting “{sheet.title}”"[:200]
    await map_ops.add_version(session, parent, label, is_auto=True)
    await session.delete(sheet)
    await _renumber(session, [s for s in sheets if s.id != sheet.id])
    _touch(parent)
    await session.commit()
    await _sheets_changed(parent.id, live_client)
    return Response(status_code=204)
