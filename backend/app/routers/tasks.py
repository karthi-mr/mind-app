"""Tasks across every map the user can open (their own and shared with them)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Header
from pydantic import BaseModel
from sqlalchemy import select, text

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map
from app.schemas.sheet import dump_content
from app.services import map_ops
from app.services.access import sheet_access
from app.services.live import rooms
from app.services.sheet_migrations import migrate_content

router = APIRouter(tags=["tasks"])

MAX_TASKS = 500


class TaskOut(BaseModel):
    map_id: uuid.UUID
    map_title: str
    sheet_id: uuid.UUID
    sheet_title: str
    topic_id: str
    title: str
    start: str | None
    due: str | None
    assignee: str | None
    progress: int | None
    done: bool
    can_edit: bool


class TaskDone(BaseModel):
    done: bool


class TaskSaved(BaseModel):
    revision: int


@router.get("/tasks", response_model=list[TaskOut])
async def list_tasks(
    user: CurrentUser, session: DbSession, include_done: bool = False
) -> list[TaskOut]:
    """Topics with task details, soonest due first (no due date last)."""
    stmt = text(
        """
        select m.id as map_id, m.title as map_title, s.id as sheet_id, s.title as sheet_title,
               t.topic_id, coalesce(t.topic ->> 'title', '') as title,
               t.topic -> 'task' ->> 'start' as start,
               t.topic -> 'task' ->> 'due' as due,
               t.topic -> 'task' ->> 'assignee' as assignee,
               (t.topic -> 'task' ->> 'progress')::int as progress,
               coalesce((t.topic -> 'task' ->> 'done')::boolean, false) as done,
               (m.user_id = :user_id or mm.role = 'editor') as can_edit
        from sheets s
        join maps m on m.id = s.map_id
        left join map_members mm on mm.map_id = m.id and mm.user_id = :user_id
        cross join lateral jsonb_each(s.content -> 'topics') as t(topic_id, topic)
        where m.deleted_at is null and m.is_template = false
          and (m.user_id = :user_id or mm.user_id is not null)
          and jsonb_typeof(t.topic -> 'task') = 'object'
          and (:include_done or not coalesce((t.topic -> 'task' ->> 'done')::boolean, false))
        order by (t.topic -> 'task' ->> 'due') is null,
                 t.topic -> 'task' ->> 'due', m.title, s.position, t.topic_id
        limit :limit
        """
    )
    rows = await session.execute(
        stmt, {"user_id": user.id, "include_done": include_done, "limit": MAX_TASKS}
    )
    return [
        TaskOut(
            map_id=r.map_id,
            map_title=r.map_title,
            sheet_id=r.sheet_id,
            sheet_title=r.sheet_title,
            topic_id=r.topic_id,
            title=(r.title or "(untitled topic)")[:300],
            start=r.start,
            due=r.due,
            assignee=r.assignee,
            progress=r.progress,
            done=r.done,
            can_edit=bool(r.can_edit),
        )
        for r in rows
    ]


@router.patch("/tasks/{sheet_id}/{topic_id}", response_model=TaskSaved)
async def set_task_done(
    sheet_id: uuid.UUID,
    topic_id: str,
    body: TaskDone,
    user: CurrentUser,
    session: DbSession,
    live_client: Annotated[str | None, Header(alias="X-Live-Client", max_length=64)] = None,
) -> TaskSaved:
    """Tick a task done (or not) without opening its map; open editors merge it in."""
    sheet, _, _ = await sheet_access(session, sheet_id, user, edit=True)
    locked = await session.scalar(
        select(Map)
        .where(Map.id == sheet.map_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    assert locked is not None
    await session.refresh(sheet)
    content = migrate_content(sheet.content)
    topic = content.get("topics", {}).get(topic_id)
    if not isinstance(topic, dict) or not isinstance(topic.get("task"), dict):
        raise ApiError(404, "not_found", "Task not found")
    topic["task"] = {**topic["task"], "done": body.done}
    if body.done:
        topic["task"]["progress"] = 100
    checked = map_ops.validated(content)
    sheet.content = dump_content(checked)
    now = map_ops.now()
    sheet.updated_at = now
    locked.revision += 1
    locked.updated_at = now
    await session.commit()
    await rooms.broadcast(
        locked.id,
        {"type": "saved", "sheetId": str(sheet.id), "revision": locked.revision},
        exclude=live_client,
    )
    return TaskSaved(revision=locked.revision)
