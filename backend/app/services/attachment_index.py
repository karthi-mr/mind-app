"""Keep attachment_texts filled: right after an upload, and for older files in the background."""

import asyncio
import logging
import re
import uuid

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from app.db import SessionLocal
from app.models import Attachment, AttachmentText
from app.services.file_text import READABLE, extract_text
from app.storage import StorageBackend

logger = logging.getLogger("app.attachment_index")

# Reading a big PDF keeps a processor busy, so files are read one at a time.
_one_at_a_time = asyncio.Semaphore(1)


async def index_attachment(attachment_id: uuid.UUID, storage: StorageBackend) -> None:
    async with SessionLocal() as session:
        row = await session.get(Attachment, attachment_id)
        if row is None or await session.get(AttachmentText, attachment_id) is not None:
            return
        found = ""
        if row.mime in READABLE:
            try:
                data = await storage.read(row.storage_key)
            except FileNotFoundError:
                return
            async with _one_at_a_time:
                found = await asyncio.to_thread(extract_text, row.mime, data)
        # The name is searchable too: "budget_2026.pdf" by "budget".
        name = re.sub(r"[\W_]+", " ", row.filename)
        try:
            await session.execute(
                insert(AttachmentText)
                .values(
                    attachment_id=attachment_id,
                    plain_text=found,
                    text=func.to_tsvector("simple", f"{name} {found}"),
                )
                .on_conflict_do_nothing()
            )
            await session.commit()
        except IntegrityError:
            await session.rollback()  # deleted while it was being read


async def index_missing(storage: StorageBackend) -> int:
    """Read every attachment that hasn't been read yet; returns how many were tried."""
    async with SessionLocal() as session:
        ids = (
            await session.scalars(
                select(Attachment.id)
                .outerjoin(AttachmentText, AttachmentText.attachment_id == Attachment.id)
                .where(AttachmentText.attachment_id.is_(None))
                .order_by(Attachment.created_at.desc())
            )
        ).all()
    for attachment_id in ids:
        try:
            await index_attachment(attachment_id, storage)
        except Exception:
            logger.exception("Could not index attachment %s", attachment_id)
    return len(ids)
