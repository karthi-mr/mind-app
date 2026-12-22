"""Deleting uploads nothing refers to any more.

Removing an image or attachment from a topic keeps the file, so undo (and restoring an
older version) can bring it back. An upload is deleted once it is older than the grace
period and its id appears in none of its map's sheets or saved versions.
"""

import json
import logging
import uuid
from collections import defaultdict
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Attachment, MapVersion, Sheet
from app.services.map_ops import now
from app.storage import StorageBackend

logger = logging.getLogger("app.cleanup")

UNUSED_UPLOAD_GRACE = timedelta(days=7)


async def _map_text(session: AsyncSession, map_id: uuid.UUID) -> str:
    """Everything of a map that can refer to an upload, as one searchable string."""
    contents = (await session.scalars(select(Sheet.content).where(Sheet.map_id == map_id))).all()
    snapshots = (
        await session.scalars(select(MapVersion.snapshot).where(MapVersion.map_id == map_id))
    ).all()
    return json.dumps([*contents, *snapshots])


async def delete_unused_uploads(
    session: AsyncSession, storage: StorageBackend, grace: timedelta = UNUSED_UPLOAD_GRACE
) -> int:
    """Delete old uploads no sheet or version refers to; returns how many went."""
    candidates = (
        await session.scalars(select(Attachment).where(Attachment.created_at < now() - grace))
    ).all()
    by_map: dict[uuid.UUID, list[Attachment]] = defaultdict(list)
    for att in candidates:
        by_map[att.map_id].append(att)

    unused: list[Attachment] = []
    for map_id, attachments in by_map.items():
        text = await _map_text(session, map_id)
        unused += [a for a in attachments if str(a.id) not in text]
    if not unused:
        return 0
    keys = [a.storage_key for a in unused]
    for att in unused:
        await session.delete(att)
    # Rows first, files after: a failed commit never leaves rows pointing at missing files.
    await session.commit()
    for key in keys:
        await storage.delete(key)
    logger.info("Deleted %d unused uploads", len(unused))
    return len(unused)
