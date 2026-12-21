"""Shared map operations: building maps from sheet lists, snapshots, versions and purging."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Attachment, Map, MapVersion, Sheet
from app.schemas.sheet import SheetContent, dump_content
from app.services.search_index import reindex_sheet
from app.services.sheet_migrations import migrate_content
from app.storage import StorageBackend

AUTO_VERSION_INTERVAL = timedelta(minutes=10)
MAX_AUTO_VERSIONS = 50
TRASH_RETENTION = timedelta(days=30)


def now() -> datetime:
    return datetime.now(UTC)


async def sheets_of(session: AsyncSession, map_id: uuid.UUID) -> list[Sheet]:
    stmt = select(Sheet).where(Sheet.map_id == map_id).order_by(Sheet.position)
    return list((await session.scalars(stmt)).all())


def validated(content: dict[str, Any]) -> SheetContent:
    return SheetContent.model_validate(migrate_content(content))


async def add_sheets(
    session: AsyncSession, target: Map, sheets: list[dict[str, Any]], start: int = 0
) -> list[Sheet]:
    """Add sheets ({"title", "content"} dicts; an "id" is kept) to a flushed map and index them."""
    created: list[Sheet] = []
    for offset, spec in enumerate(sheets):
        content = validated(spec["content"])
        sheet = Sheet(
            id=uuid.UUID(str(spec["id"])) if spec.get("id") else uuid.uuid4(),
            map_id=target.id,
            title=str(spec.get("title") or f"Sheet {start + offset + 1}")[:200],
            position=start + offset,
            content=dump_content(content),
        )
        session.add(sheet)
        created.append(sheet)
        await session.flush()
        await reindex_sheet(session, target.id, sheet.id, content)
    return created


async def new_map(
    session: AsyncSession,
    user_id: uuid.UUID,
    title: str,
    folder_id: uuid.UUID | None,
    sheets: list[dict[str, Any]],
) -> Map:
    created = Map(user_id=user_id, title=title, folder_id=folder_id)
    session.add(created)
    await session.flush()
    await add_sheets(session, created, sheets)
    return created


async def snapshot(session: AsyncSession, map_id: uuid.UUID) -> dict[str, Any]:
    """Every sheet of a map, as stored in map_versions.snapshot and template content."""
    return {
        "sheets": [
            {"id": str(s.id), "title": s.title, "position": s.position, "content": s.content}
            for s in await sheets_of(session, map_id)
        ]
    }


async def add_version(
    session: AsyncSession, target: Map, label: str | None, is_auto: bool
) -> MapVersion:
    version = MapVersion(
        map_id=target.id,
        label=label,
        is_auto=is_auto,
        snapshot=await snapshot(session, target.id),
        created_at=now(),
    )
    session.add(version)
    await session.flush()
    if is_auto:
        await _prune_auto_versions(session, target.id)
    return version


async def _prune_auto_versions(session: AsyncSession, map_id: uuid.UUID) -> None:
    keep = (
        select(MapVersion.id)
        .where(MapVersion.map_id == map_id, MapVersion.is_auto.is_(True))
        .order_by(MapVersion.created_at.desc())
        .limit(MAX_AUTO_VERSIONS)
    )
    await session.execute(
        delete(MapVersion).where(
            MapVersion.map_id == map_id,
            MapVersion.is_auto.is_(True),
            MapVersion.id.not_in(keep),
        )
    )


async def auto_version_if_due(session: AsyncSession, target: Map) -> None:
    """Called after each save: keep a snapshot at most every 10 minutes of editing."""
    latest = await session.scalar(
        select(func.max(MapVersion.created_at)).where(MapVersion.map_id == target.id)
    )
    if latest is None or now() - latest >= AUTO_VERSION_INTERVAL:
        await add_version(session, target, None, is_auto=True)


async def replace_sheets(session: AsyncSession, target: Map, sheets: list[dict[str, Any]]) -> None:
    """Make the map's sheets exactly these (used by version restore). Sheet ids are kept."""
    # ORM deletes (not a bulk DELETE) so the old rows leave the session before ids are reused.
    for old in await sheets_of(session, target.id):
        await session.delete(old)
    await session.flush()
    ordered = sorted(sheets, key=lambda s: int(s.get("position", 0)))
    await add_sheets(session, target, ordered)


async def purge_map(session: AsyncSession, storage: StorageBackend, target: Map) -> None:
    """Delete a map for good, including its uploaded files."""
    keys = await session.scalars(
        select(Attachment.storage_key).where(Attachment.map_id == target.id)
    )
    for key in keys.all():
        await storage.delete(key)
    if target.thumbnail_path:
        await storage.delete(target.thumbnail_path)
    await session.delete(target)


async def empty_trash(session: AsyncSession, storage: StorageBackend, user_id: uuid.UUID) -> int:
    """Delete every map in the user's trash for good; returns how many went.

    Rows go first (one commit) and files after, so a failed commit never loses files of
    maps that are still there.
    """
    trashed = list(
        (
            await session.scalars(
                select(Map).where(Map.user_id == user_id, Map.deleted_at.is_not(None))
            )
        ).all()
    )
    if not trashed:
        return 0
    ids = [m.id for m in trashed]
    keys = list(
        (
            await session.scalars(select(Attachment.storage_key).where(Attachment.map_id.in_(ids)))
        ).all()
    )
    keys += [m.thumbnail_path for m in trashed if m.thumbnail_path]
    for target in trashed:
        await session.delete(target)
    await session.commit()
    for key in keys:
        await storage.delete(key)
    return len(trashed)


async def purge_expired_trash(
    session: AsyncSession, storage: StorageBackend, user_id: uuid.UUID
) -> None:
    cutoff = now() - TRASH_RETENTION
    expired = await session.scalars(
        select(Map).where(
            Map.user_id == user_id, Map.deleted_at.is_not(None), Map.deleted_at < cutoff
        )
    )
    for old in expired.all():
        await purge_map(session, storage, old)
