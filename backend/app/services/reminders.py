"""Task reminders: a notification when a task is due today, or has gone overdue.

Each person who can open the map (owner and members) hears once per task and due date,
unless they turned reminders off in Settings. Only tasks due in the last week count, so
long-forgotten tasks don't flood the bell.
"""

from datetime import date, timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Notification

LOOKBACK_DAYS = 7

_DUE_TASKS = text(
    """
    with tasks as (
        select m.id as map_id, s.id as sheet_id, t.topic_id,
               coalesce(nullif(t.topic ->> 'title', ''), 'Untitled topic') as title,
               t.topic -> 'task' ->> 'due' as due
        from sheets s
        join maps m on m.id = s.map_id
        cross join lateral jsonb_each(s.content -> 'topics') as t(topic_id, topic)
        where m.deleted_at is null and m.is_template = false
          and jsonb_typeof(t.topic -> 'task') = 'object'
          and not coalesce((t.topic -> 'task' ->> 'done')::boolean, false)
          and coalesce((t.topic -> 'task' ->> 'progress')::int, 0) < 100
          and (t.topic -> 'task' ->> 'due') ~ '^\\d{4}-\\d{2}-\\d{2}$'
          and (t.topic -> 'task' ->> 'due') between :earliest and :today
    ),
    people as (
        select id as map_id, user_id from maps
        union
        select map_id, user_id from map_members
    )
    select tasks.*, people.user_id
    from tasks
    join people on people.map_id = tasks.map_id
    join users u on u.id = people.user_id
    where coalesce((u.preferences ->> 'task_reminders')::boolean, true)
      and not exists (
        select 1 from notifications n
        where n.user_id = people.user_id and n.kind = 'due'
          and n.sheet_id = tasks.sheet_id and n.topic_id = tasks.topic_id
          and n.comment_id = 'due:' || tasks.due
      )
    limit 2000
    """
)


def _when(due: str, today: date) -> str:
    if due == today.isoformat():
        return "due today"
    days = (today - date.fromisoformat(due)).days
    return f"overdue by {days} day{'s' if days != 1 else ''}"


async def send_due_reminders(session: AsyncSession, today: date) -> int:
    """Create the reminders not sent yet; returns how many."""
    rows = await session.execute(
        _DUE_TASKS,
        {
            "today": today.isoformat(),
            "earliest": (today - timedelta(days=LOOKBACK_DAYS)).isoformat(),
        },
    )
    count = 0
    for r in rows.all():
        session.add(
            Notification(
                user_id=r.user_id,
                kind="due",
                map_id=r.map_id,
                sheet_id=r.sheet_id,
                topic_id=r.topic_id,
                # Marks which due date this reminder was for, so it's sent once per date.
                comment_id=f"due:{r.due}",
                actor_name="Reminder",
                text=f"{r.title} · {_when(r.due, today)}"[:500],
            )
        )
        count += 1
    if count:
        await session.commit()
    return count
