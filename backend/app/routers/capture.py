"""Quick capture: add ideas to a map without opening it (an "Inbox" map by default)."""

import secrets
import uuid
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map
from app.schemas.sheet import dump_content
from app.services import changes, map_ops
from app.services.live import rooms
from app.services.search_index import reindex_sheet
from app.services.sheet_defaults import blank_sheet_content

router = APIRouter(tags=["capture"])

INBOX_TITLE = "Inbox"
MAX_LINES = 50


class CaptureIn(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    map_id: uuid.UUID | None = None


class CaptureOut(BaseModel):
    map_id: uuid.UUID
    map_title: str
    added: int


def _ideas(text: str) -> list[str]:
    """One idea per non-empty line; list bullets and checkboxes are dropped."""
    ideas = []
    for line in text.splitlines():
        line = line.strip().removeprefix("- [ ] ").removeprefix("- [x] ")
        line = line.lstrip("-*•").strip()
        if line:
            ideas.append(line[:500])
    return ideas[:MAX_LINES]


def _new_topic(title: str, parent_id: str) -> dict[str, Any]:
    topic: dict[str, Any] = blank_sheet_content()["topics"]["t_root"]
    topic.update(id=f"t_{secrets.token_hex(6)}", title=title, parentId=parent_id)
    return topic


@router.post("/capture", response_model=CaptureOut, status_code=201)
async def capture(body: CaptureIn, user: CurrentUser, session: DbSession) -> CaptureOut:
    ideas = _ideas(body.text)
    if not ideas:
        raise ApiError(422, "empty_capture", "Type an idea to capture")
    if body.map_id is not None:
        target = await session.get(Map, body.map_id)
        if target is None or target.user_id != user.id or target.deleted_at is not None:
            raise ApiError(404, "not_found", "Map not found")
    else:
        target = await session.scalar(
            select(Map)
            .where(Map.user_id == user.id, Map.title == INBOX_TITLE, Map.deleted_at.is_(None))
            .order_by(Map.created_at)
            .limit(1)
        )
        if target is None:
            content = blank_sheet_content(INBOX_TITLE)
            target = await map_ops.new_map(
                session, user.id, INBOX_TITLE, None, [{"title": "Ideas", "content": content}]
            )
    # Same lock as a save, so a capture and an editor save can't both win.
    locked = await session.scalar(
        select(Map)
        .where(Map.id == target.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    assert locked is not None
    sheet = (await map_ops.sheets_of(session, locked.id))[0]
    content = dict(sheet.content)
    topics = dict(content["topics"])
    root_id = content["rootTopicId"]
    root = dict(topics[root_id])
    root["children"] = list(root["children"])
    for idea in ideas:
        topic = _new_topic(idea, root_id)
        topics[topic["id"]] = topic
        root["children"].append(topic["id"])
    topics[root_id] = root
    content["topics"] = topics
    checked = map_ops.validated(content)
    before = sheet.content
    sheet.content = dump_content(checked)
    now = map_ops.now()
    await changes.record(session, locked, sheet.id, user, before, sheet.content, now)
    sheet.updated_at = now
    locked.revision += 1
    locked.updated_at = now
    await reindex_sheet(session, locked.id, sheet.id, checked)
    await session.commit()
    # Anyone with the map open merges the new ideas in.
    await rooms.broadcast(
        locked.id, {"type": "saved", "sheetId": str(sheet.id), "revision": locked.revision}
    )
    return CaptureOut(map_id=locked.id, map_title=locked.title, added=len(ideas))
