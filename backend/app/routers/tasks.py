"""Tasks across every map the user can open (their own, shared with them, and their teams')."""

import uuid
from datetime import UTC, date, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Header
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select, text

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map
from app.schemas.sheet import dump_content
from app.services import changes, map_ops, recurrence
from app.services.access import CAN_EDIT_SQL, CAN_OPEN_SQL, sheet_access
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
    # "every 2 weeks" as {"every": 2, "unit": "week"}; None for a one-off task.
    repeat: dict[str, Any] | None = None
    # Titles of the unfinished tasks this one waits for.
    blocked_by: list[str] = []


class TaskPatch(BaseModel):
    """Tick a task done (or not), move its due date (a start date moves with it), and/or hand it
    to someone."""

    done: bool | None = None
    due: date | None = None
    # Hand the task to someone; "" for nobody.
    assignee: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def _something(self) -> "TaskPatch":
        if self.done is None and self.due is None and self.assignee is None:
            raise ValueError("send done, due or assignee")
        return self


class TaskSaved(BaseModel):
    revision: int


@router.get("/tasks", response_model=list[TaskOut])
async def list_tasks(
    user: CurrentUser,
    session: DbSession,
    include_done: bool = False,
    team_id: uuid.UUID | None = None,
) -> list[TaskOut]:
    """Topics with task details, soonest due first (no due date last); one team's with `team_id`."""
    stmt = text(
        """
        select m.id as map_id, m.title as map_title, s.id as sheet_id, s.title as sheet_title,
               t.topic_id, coalesce(t.topic ->> 'title', '') as title,
               t.topic -> 'task' ->> 'start' as start,
               t.topic -> 'task' ->> 'due' as due,
               t.topic -> 'task' ->> 'assignee' as assignee,
               (t.topic -> 'task' ->> 'progress')::int as progress,
               coalesce((t.topic -> 'task' ->> 'done')::boolean, false) as done,
               case when jsonb_typeof(t.topic -> 'task' -> 'repeat') = 'object'
                    then t.topic -> 'task' -> 'repeat' end as repeat,
               (select coalesce(jsonb_agg(left(p.topic ->> 'title', 200)), '[]'::jsonb)
                from jsonb_array_elements_text(
                       case when jsonb_typeof(t.topic -> 'task' -> 'after') = 'array'
                            then t.topic -> 'task' -> 'after' else '[]'::jsonb end) as a(id)
                cross join lateral (select s.content -> 'topics' -> a.id as topic) as p
                where a.id <> t.topic_id
                  and jsonb_typeof(p.topic -> 'task') = 'object'
                  and not coalesce((p.topic -> 'task' ->> 'done')::boolean, false)
               ) as blocked_by,
               """
        + CAN_EDIT_SQL
        + """ as can_edit
        from sheets s
        join maps m on m.id = s.map_id
        cross join lateral jsonb_each(s.content -> 'topics') as t(topic_id, topic)
        where m.deleted_at is null and m.is_template = false
          and """
        + CAN_OPEN_SQL
        + """
          and jsonb_typeof(t.topic -> 'task') = 'object'
          and (cast(:team_id as uuid) is null or m.team_id = cast(:team_id as uuid))
          and (:include_done or not coalesce((t.topic -> 'task' ->> 'done')::boolean, false))
        order by (t.topic -> 'task' ->> 'due') is null,
                 t.topic -> 'task' ->> 'due', m.title, s.position, t.topic_id
        limit :limit
        """
    )
    rows = await session.execute(
        stmt,
        {
            "user_id": user.id,
            "include_done": include_done,
            "team_id": team_id,
            "limit": MAX_TASKS,
        },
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
            repeat=r.repeat,
            blocked_by=[title or "(untitled topic)" for title in r.blocked_by],
        )
        for r in rows
    ]


def _move_due(task: dict[str, Any], due: date) -> dict[str, Any]:
    """The task due on `due`; a start date keeps its distance from the due date."""
    old = _day(task.get("due"))
    start = _day(task.get("start"))
    task = {**task, "due": due.isoformat()}
    if start is not None:
        shifted = start + (due - old) if old is not None else start
        task["start"] = min(shifted, due).isoformat()
    return task


def _day(value: Any) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10]) if value else None
    except ValueError:
        return None


@router.patch("/tasks/{sheet_id}/{topic_id}", response_model=TaskSaved)
async def set_task_done(
    sheet_id: uuid.UUID,
    topic_id: str,
    body: TaskPatch,
    user: CurrentUser,
    session: DbSession,
    live_client: Annotated[str | None, Header(alias="X-Live-Client", max_length=64)] = None,
) -> TaskSaved:
    """Tick a task done (or not), move it to another day or hand it to someone, without
    opening its map; open editors merge it in."""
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
    task = {**topic["task"]}
    if body.done is not None:
        task["done"] = body.done
        if body.done:
            task["progress"] = 100
            if task.get("repeat"):
                task = recurrence.roll(task, datetime.now(UTC).date())
    if body.due is not None:
        task = _move_due(task, body.due)
    if body.assignee is not None:
        task["assignee"] = body.assignee.strip() or None
    topic["task"] = task
    checked = map_ops.validated(content)
    before = sheet.content
    sheet.content = dump_content(checked)
    now = map_ops.now()
    await changes.record(session, locked, sheet.id, user, before, sheet.content, now)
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
