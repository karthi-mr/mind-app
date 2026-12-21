"""Sheets: Phase 2 covers list, get and save. Create/reorder/duplicate/delete land in Phase 7."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter
from sqlalchemy import select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map, Sheet, User
from app.schemas.sheet import dump_content
from app.schemas.sheets_api import SaveResult, SheetOut, SheetSave, SheetSummary
from app.services.search_index import reindex_sheet
from app.services.sheet_migrations import migrate_content

router = APIRouter(tags=["sheets"])


async def owned_map(session: DbSession, map_id: uuid.UUID, user: User) -> Map:
    found = await session.get(Map, map_id)
    if found is None or found.user_id != user.id:
        raise ApiError(404, "not_found", "Map not found")
    return found


async def _owned_sheet(session: DbSession, sheet_id: uuid.UUID, user: User) -> tuple[Sheet, Map]:
    sheet = await session.get(Sheet, sheet_id)
    if sheet is None:
        raise ApiError(404, "not_found", "Sheet not found")
    parent = await session.get(Map, sheet.map_id)
    if parent is None or parent.user_id != user.id:
        raise ApiError(404, "not_found", "Sheet not found")
    return sheet, parent


@router.get("/maps/{map_id}/sheets", response_model=list[SheetSummary])
async def list_sheets(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> list[Sheet]:
    await owned_map(session, map_id, user)
    stmt = select(Sheet).where(Sheet.map_id == map_id).order_by(Sheet.position)
    return list((await session.scalars(stmt)).all())


@router.get("/sheets/{sheet_id}", response_model=SheetOut)
async def get_sheet(sheet_id: uuid.UUID, user: CurrentUser, session: DbSession) -> SheetOut:
    sheet, parent = await _owned_sheet(session, sheet_id, user)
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
    sheet_id: uuid.UUID, body: SheetSave, user: CurrentUser, session: DbSession
) -> SaveResult:
    sheet, _ = await _owned_sheet(session, sheet_id, user)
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
    sheet.content = dump_content(body.content)
    sheet.updated_at = now
    parent.revision += 1
    parent.updated_at = now
    await reindex_sheet(session, parent.id, sheet.id, body.content)
    await session.commit()
    return SaveResult(revision=parent.revision, updated_at=now)
