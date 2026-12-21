"""Keep topic_search in step with a sheet's content (called on every save)."""

import re
import uuid

from sqlalchemy import delete, func, insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import TopicSearch
from app.schemas.sheet import SheetContent

_CHUNK = 1000  # asyncpg allows ~32k bind params per statement


def topic_text(sheet: SheetContent, topic_id: str) -> str:
    topic = sheet.topics[topic_id]
    parts = [topic.title, *topic.labels]
    if topic.notes:
        parts.append(topic.notes.text)
    return " ".join(p for p in parts if p).strip()


async def reindex_sheet(
    session: AsyncSession, map_id: uuid.UUID, sheet_id: uuid.UUID, sheet: SheetContent
) -> None:
    await session.execute(delete(TopicSearch).where(TopicSearch.sheet_id == sheet_id))
    rows = [
        {
            "map_id": map_id,
            "sheet_id": sheet_id,
            "topic_id": tid,
            "plain_text": text,
            "text": func.to_tsvector("simple", text),
        }
        for tid in sheet.topics
        if (text := topic_text(sheet, tid))
    ]
    for start in range(0, len(rows), _CHUNK):
        await session.execute(insert(TopicSearch).values(rows[start : start + _CHUNK]))


def prefix_tsquery(q: str) -> str | None:
    """A safe prefix query for to_tsquery: "road pla" -> "road:* & pla:*" (None if no words)."""
    words = re.findall(r"\w+", q.lower())[:10]
    return " & ".join(f"{w}:*" for w in words) or None


def like_pattern(q: str) -> str:
    escaped = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
