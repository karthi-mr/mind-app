"""Change history of a map: who changed what and when, and undoing one change."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Header, Query
from pydantic import BaseModel, ValidationError
from sqlalchemy import or_, select, text
from sqlalchemy.orm import aliased

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map, MapChange, Sheet
from app.schemas.sheet import dump_content
from app.services import changes, map_ops
from app.services.access import CAN_OPEN_SQL, map_access
from app.services.live import rooms
from app.services.search_index import reindex_sheet
from app.services.sheet_migrations import migrate_content

router = APIRouter(tags=["changes"])


class ChangeOut(BaseModel):
    id: uuid.UUID
    sheet_id: uuid.UUID
    sheet_title: str
    user_id: uuid.UUID | None
    user_name: str
    created_at: datetime
    updated_at: datetime
    items: list[str]
    added: int
    removed: int
    edited: int
    is_undo: bool
    undone_at: datetime | None
    undone_by: str | None
    can_undo: bool


class ActivityOut(ChangeOut):
    map_id: uuid.UUID
    map_title: str


class UndoOut(BaseModel):
    revision: int
    # Parts left as they are because they've been changed again since.
    skipped: int


@router.get("/maps/{map_id}/changes", response_model=list[ChangeOut])
async def list_changes(
    map_id: uuid.UUID,
    user: CurrentUser,
    session: DbSession,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    before: datetime | None = None,
) -> list[ChangeOut]:
    """Newest first; pass the last one's updated_at as `before` for older ones."""
    _, role = await map_access(session, map_id, user)
    stmt = (
        select(MapChange, Sheet.title)
        .join(Sheet, Sheet.id == MapChange.sheet_id)
        .where(MapChange.map_id == map_id)
    )
    if before is not None:
        stmt = stmt.where(MapChange.updated_at < before)
    rows = await session.execute(stmt.order_by(MapChange.updated_at.desc()).limit(limit))
    out = []
    for change, sheet_title in rows.all():
        items, counts = changes.describe(change.diff)
        out.append(
            ChangeOut(
                id=change.id,
                sheet_id=change.sheet_id,
                sheet_title=sheet_title,
                user_id=change.user_id,
                user_name=change.user_name,
                created_at=change.created_at,
                updated_at=change.updated_at,
                items=items,
                is_undo=change.undo_of is not None,
                undone_at=change.undone_at,
                undone_by=change.undone_by,
                can_undo=role != "viewer" and change.undone_at is None,
                **counts,
            )
        )
    return out


@router.get("/activity", response_model=list[ActivityOut])
async def activity(
    user: CurrentUser,
    session: DbSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 40,
    before: datetime | None = None,
    others_only: bool = False,
) -> list[ActivityOut]:
    """Recent changes across every map you can open (yours, shared with you, your teams')."""
    m = aliased(Map, name="m")
    stmt = (
        select(MapChange, Sheet.title, m.id, m.title)
        .join(Sheet, Sheet.id == MapChange.sheet_id)
        .join(m, m.id == MapChange.map_id)
        .where(
            m.deleted_at.is_(None),
            ~m.is_template,
            text(CAN_OPEN_SQL).bindparams(user_id=user.id),
        )
    )
    if before is not None:
        stmt = stmt.where(MapChange.updated_at < before)
    if others_only:
        stmt = stmt.where(or_(MapChange.user_id.is_(None), MapChange.user_id != user.id))
    rows = await session.execute(stmt.order_by(MapChange.updated_at.desc()).limit(limit))
    out = []
    for change, sheet_title, map_id, map_title in rows.all():
        items, counts = changes.describe(change.diff, limit=4)
        out.append(
            ActivityOut(
                id=change.id,
                map_id=map_id,
                map_title=map_title,
                sheet_id=change.sheet_id,
                sheet_title=sheet_title,
                user_id=change.user_id,
                user_name=change.user_name,
                created_at=change.created_at,
                updated_at=change.updated_at,
                items=items,
                is_undo=change.undo_of is not None,
                undone_at=change.undone_at,
                undone_by=change.undone_by,
                can_undo=False,
                **counts,
            )
        )
    return out


@router.post("/maps/{map_id}/changes/{change_id}/undo", response_model=UndoOut)
async def undo_change(
    map_id: uuid.UUID,
    change_id: uuid.UUID,
    user: CurrentUser,
    session: DbSession,
    live_client: Annotated[str | None, Header(alias="X-Live-Client", max_length=64)] = None,
) -> UndoOut:
    await map_access(session, map_id, user, edit=True)
    change = await session.get(MapChange, change_id)
    if change is None or change.map_id != map_id:
        raise ApiError(404, "not_found", "Change not found")
    if change.undone_at is not None:
        raise ApiError(409, "already_undone", "This change was already undone")
    locked = await session.scalar(
        select(Map)
        .where(Map.id == map_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    sheet = await session.get(Sheet, change.sheet_id)
    assert locked is not None and sheet is not None  # sheet deletion deletes its changes
    await session.refresh(sheet)
    current = migrate_content(sheet.content)
    undone, skipped = changes.undo(current, change.diff)
    try:
        checked = map_ops.validated(undone)
    except ValidationError as e:
        raise ApiError(
            409,
            "cannot_undo",
            "This change can't be undone any more: the map has changed too much since",
        ) from e
    after = dump_content(checked)
    if after == sheet.content:
        raise ApiError(
            409, "nothing_to_undo", "Nothing left to undo: those parts were changed again since"
        )
    now = map_ops.now()
    before = sheet.content
    sheet.content = after
    sheet.updated_at = now
    locked.revision += 1
    locked.updated_at = now
    change.undone_at = now
    change.undone_by = user.display_name[:120]
    await changes.record(session, locked, sheet.id, user, before, after, now, undo_of=change.id)
    await reindex_sheet(session, locked.id, sheet.id, checked)
    await session.commit()
    # Everyone with the map open (this person's editor too) merges the undo in.
    await rooms.broadcast(
        locked.id,
        {"type": "saved", "sheetId": str(sheet.id), "revision": locked.revision},
        exclude=live_client,
    )
    return UndoOut(revision=locked.revision, skipped=skipped)
