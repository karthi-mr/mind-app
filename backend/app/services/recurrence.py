"""Recurring tasks: when one is ticked done it moves to its next date and starts again.

The next date is the first step after the old due date that isn't in the past (so a task left
overdue for weeks comes back once, not once per missed week). A start date keeps its distance
from the due date. The frontend has the same rules in src/lib/recurrence.ts.
"""

import calendar
from datetime import date, timedelta
from typing import Any


def step(day: date, every: int, unit: str) -> date:
    if unit == "day":
        return day + timedelta(days=every)
    if unit == "week":
        return day + timedelta(weeks=every)
    months = every * (12 if unit == "year" else 1)
    total = day.month - 1 + months
    year, month = day.year + total // 12, total % 12 + 1
    # The 31st becomes the last day of a shorter month; 29 February the 28th.
    return date(year, month, min(day.day, calendar.monthrange(year, month)[1]))


def _day(value: Any) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10]) if value else None
    except ValueError:
        return None


def roll(task: dict[str, Any], today: date) -> dict[str, Any]:
    """The task after ticking it done: its next occurrence, not done, progress 0."""
    repeat = task.get("repeat") or {}
    every, unit = int(repeat.get("every") or 1), str(repeat.get("unit") or "day")
    due = _day(task.get("due")) or today
    nxt = step(due, every, unit)
    # Months are stepped from the original date each time, so the 31st stays the 31st.
    n = 1
    while nxt < today and n < 10_000:
        n += 1
        nxt = step(due, every * n, unit)
    out = {**task, "due": nxt.isoformat(), "done": False, "progress": 0}
    start = _day(task.get("start"))
    if start is not None:
        out["start"] = min(start + (nxt - due), nxt).isoformat()
    return out
