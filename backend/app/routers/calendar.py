"""Calendar subscription: a private .ics link with every task that has a due date, for
calendar apps (Apple Calendar, Outlook, Google Calendar, Thunderbird).

The link carries a random secret instead of a sign-in, because calendar apps can't sign in.
Anyone who has the link can read the task titles in it, so it can be reset (the old link stops
working) or turned off.
"""

import secrets
from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel
from sqlalchemy import select, text

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import User
from app.services.access import CAN_OPEN_SQL

router = APIRouter(tags=["calendar"])

MAX_EVENTS = 2000


class FeedOut(BaseModel):
    # None when the subscription link is off.
    token: str | None


@router.get("/calendar/feed", response_model=FeedOut)
async def get_feed(user: CurrentUser) -> FeedOut:
    return FeedOut(token=user.calendar_token)


@router.post("/calendar/feed", response_model=FeedOut)
async def reset_feed(user: CurrentUser, session: DbSession) -> FeedOut:
    """Turn the link on, or give it a new secret so the old link stops working."""
    user.calendar_token = secrets.token_urlsafe(32)
    await session.commit()
    return FeedOut(token=user.calendar_token)


@router.delete("/calendar/feed", status_code=204)
async def turn_off_feed(user: CurrentUser, session: DbSession) -> Response:
    user.calendar_token = None
    await session.commit()
    return Response(status_code=204)


_TASKS = text(
    """
    select m.id as map_id, m.title as map_title, s.id as sheet_id, s.title as sheet_title,
           t.topic_id, coalesce(nullif(t.topic ->> 'title', ''), 'Untitled topic') as title,
           t.topic -> 'task' ->> 'start' as start,
           t.topic -> 'task' ->> 'due' as due,
           t.topic -> 'task' ->> 'assignee' as assignee,
           coalesce((t.topic -> 'task' ->> 'done')::boolean, false) as done,
           case when jsonb_typeof(t.topic -> 'task' -> 'repeat') = 'object'
                then t.topic -> 'task' -> 'repeat' end as repeat
    from sheets s
    join maps m on m.id = s.map_id
    cross join lateral jsonb_each(s.content -> 'topics') as t(topic_id, topic)
    where m.deleted_at is null and m.is_template = false
      and """
    + CAN_OPEN_SQL
    + """
      and jsonb_typeof(t.topic -> 'task') = 'object'
      and (t.topic -> 'task' ->> 'due') ~ '^\\d{4}-\\d{2}-\\d{2}'
    order by t.topic -> 'task' ->> 'due'
    limit :limit
    """
)


def _escape(value: str) -> str:
    """Text as an iCalendar TEXT value (RFC 5545 3.3.11)."""
    return (
        value.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
        .replace("\r", "\\n")
    )


def _fold(line: str) -> str:
    """Lines longer than 75 octets continue on the next line after a space (RFC 5545 3.1)."""
    out: list[str] = []
    chunk = ""
    for ch in line:
        if len((chunk + ch).encode("utf-8")) > (75 if not out else 74):
            out.append(chunk)
            chunk = ""
        chunk += ch
    out.append(chunk)
    return "\r\n ".join(out)


def _day(value: str | None) -> date | None:
    try:
        return date.fromisoformat(value[:10]) if value else None
    except ValueError:
        return None


def _origin(request: Request) -> str:
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or "localhost"
    return f"{proto.split(',')[0].strip()}://{host.split(',')[0].strip()}"


_FREQ = {"day": "DAILY", "week": "WEEKLY", "month": "MONTHLY", "year": "YEARLY"}


def _rrule(repeat: Any) -> list[str]:
    """A recurring task repeats in the calendar too (RFC 5545 RRULE)."""
    if not isinstance(repeat, dict) or repeat.get("unit") not in _FREQ:
        return []
    every = max(1, min(int(repeat.get("every") or 1), 99))
    return [f"RRULE:FREQ={_FREQ[repeat['unit']]};INTERVAL={every}"]


def build_ics(rows: list[Any], origin: str, now: datetime) -> str:
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//MindForge//Tasks//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:MindForge tasks",
        "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
        "X-PUBLISHED-TTL:PT1H",
    ]
    for r in rows:
        due = _day(r.due)
        if due is None:
            continue
        start = _day(r.start)
        first = start if start is not None and start <= due else due
        url = f"{origin}/maps/{r.map_id}?sheet={r.sheet_id}&topic={quote(str(r.topic_id), safe='')}"
        about = f"{r.map_title} · {r.sheet_title}"
        if r.assignee:
            about += f"\nAssigned to {r.assignee}"
        lines += [
            "BEGIN:VEVENT",
            f"UID:{r.sheet_id}-{quote(str(r.topic_id), safe='')}@mindforge",
            f"DTSTAMP:{stamp}",
            f"DTSTART;VALUE=DATE:{first.strftime('%Y%m%d')}",
            f"DTEND;VALUE=DATE:{(due + timedelta(days=1)).strftime('%Y%m%d')}",
            f"SUMMARY:{_escape(('✓ ' if r.done else '') + ' '.join(str(r.title).split()))}",
            f"DESCRIPTION:{_escape(about + chr(10) + url)}",
            f"URL:{url}",
            *_rrule(getattr(r, "repeat", None)),
            "TRANSP:TRANSPARENT",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold(line) for line in lines) + "\r\n"


@router.get("/calendar/{token}.ics")
async def calendar_feed(token: str, request: Request, session: DbSession) -> Response:
    """The feed itself: no sign-in, the secret in the link is the key."""
    user = (
        await session.scalar(select(User).where(User.calendar_token == token))
        if 20 <= len(token) <= 64
        else None
    )
    if user is None or user.disabled_at is not None:
        raise ApiError(404, "not_found", "This calendar link doesn't work any more")
    rows = (await session.execute(_TASKS, {"user_id": user.id, "limit": MAX_EVENTS})).all()
    body = build_ics(list(rows), _origin(request), datetime.now(UTC))
    return Response(
        body.encode("utf-8"),
        media_type="text/calendar; charset=utf-8",
        headers={
            "Content-Disposition": 'inline; filename="mindforge-tasks.ics"',
            "Cache-Control": "private, max-age=300",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
        },
    )
