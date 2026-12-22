"""Calendar: moving a task's due date, and the private .ics subscription link."""

from typing import Any

from httpx import AsyncClient

from app.routers.calendar import _fold
from tests.test_sheets import _new_map


async def _with_task(client: AsyncClient, task: dict[str, Any], title: str = "Ship it") -> Any:
    map_id, sheet_id = await _new_map(client)
    sheet = (await client.get(f"/api/sheets/{sheet_id}")).json()
    content = sheet["content"]
    root = content["topics"][content["rootTopicId"]]
    content["topics"]["t_a"] = {
        **root,
        "id": "t_a",
        "title": title,
        "parentId": root["id"],
        "children": [],
        "task": task,
    }
    root["children"] = ["t_a"]
    res = await client.put(
        f"/api/sheets/{sheet_id}", json={"content": content, "revision": sheet["revision"]}
    )
    assert res.status_code == 200, res.text
    return map_id, sheet_id


async def test_moving_a_due_date_keeps_the_start_distance(auth_client: AsyncClient) -> None:
    _, sheet_id = await _with_task(
        auth_client, {"done": False, "progress": 0, "start": "2026-12-01", "due": "2026-12-04"}
    )
    res = await auth_client.patch(f"/api/tasks/{sheet_id}/t_a", json={"due": "2026-12-10"})
    assert res.status_code == 200, res.text
    task = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["content"]["topics"]["t_a"][
        "task"
    ]
    assert task["due"] == "2026-12-10" and task["start"] == "2026-12-07"
    assert not task["done"]
    bad = await auth_client.patch(f"/api/tasks/{sheet_id}/t_a", json={"due": "12/10/2026"})
    assert bad.status_code == 422
    empty = await auth_client.patch(f"/api/tasks/{sheet_id}/t_a", json={})
    assert empty.status_code == 422


async def test_calendar_feed_link(auth_client: AsyncClient, client: AsyncClient) -> None:
    await _with_task(
        auth_client,
        {"done": False, "progress": 0, "due": "2026-12-24", "assignee": "Sam"},
        "Wrap, gifts; and\\more",
    )
    assert (await auth_client.get("/api/calendar/feed")).json() == {"token": None}
    token = (await auth_client.post("/api/calendar/feed")).json()["token"]
    assert len(token) >= 40

    # The feed needs no sign-in: a fresh client opens it with the link alone.
    auth_client.cookies.clear()
    res = await auth_client.get(
        f"/api/calendar/{token}.ics", headers={"X-Forwarded-Host": "maps.example.com"}
    )
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/calendar")
    body = res.text.replace("\r\n ", "")
    assert body.startswith("BEGIN:VCALENDAR\r\n") and body.endswith("END:VCALENDAR\r\n")
    assert "SUMMARY:Wrap\\, gifts\\; and\\\\more" in body
    assert "DTSTART;VALUE=DATE:20261224" in body and "DTEND;VALUE=DATE:20261225" in body
    assert "Assigned to Sam" in body
    assert "URL:http://maps.example.com/maps/" in body
    assert all(len(line.encode()) <= 75 for line in res.text.split("\r\n"))

    # Resetting the link retires the old one; turning it off retires both.
    await _signin(auth_client)
    new = (await auth_client.post("/api/calendar/feed")).json()["token"]
    assert new != token
    assert (await client.get(f"/api/calendar/{token}.ics")).status_code == 404
    assert (await client.get(f"/api/calendar/{new}.ics")).status_code == 200
    assert (await auth_client.delete("/api/calendar/feed")).status_code == 204
    assert (await client.get(f"/api/calendar/{new}.ics")).status_code == 404
    assert (await client.get("/api/calendar/short.ics")).status_code == 404


async def _signin(client: AsyncClient) -> None:
    res = await client.post(
        "/api/auth/login", json={"email": "me@example.com", "password": "correct-horse"}
    )
    assert res.status_code == 200, res.text


def test_long_lines_fold_without_splitting_characters() -> None:
    folded = _fold("SUMMARY:" + "é" * 60)
    parts = folded.split("\r\n ")
    assert all(len(p.encode()) <= 75 for p in parts)
    assert "".join(parts) == "SUMMARY:" + "é" * 60


async def test_recurring_task_moves_on_when_ticked(auth_client: AsyncClient) -> None:
    from datetime import UTC, date, datetime, timedelta

    today = datetime.now(UTC).date()
    due = today + timedelta(days=2)
    _, sheet_id = await _with_task(
        auth_client,
        {
            "done": False,
            "progress": 40,
            "start": (due - timedelta(days=1)).isoformat(),
            "due": due.isoformat(),
            "repeat": {"every": 1, "unit": "week"},
        },
    )
    listed = (await auth_client.get("/api/tasks")).json()
    assert listed[0]["repeat"] == {"every": 1, "unit": "week"}
    res = await auth_client.patch(f"/api/tasks/{sheet_id}/t_a", json={"done": True})
    assert res.status_code == 200, res.text
    task = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["content"]["topics"]["t_a"][
        "task"
    ]
    nxt = due + timedelta(weeks=1)
    assert task["due"] == nxt.isoformat() and task["start"] == (nxt - timedelta(days=1)).isoformat()
    assert task["done"] is False and task["progress"] == 0
    assert task["repeat"] == {"every": 1, "unit": "week"}
    assert date.fromisoformat(task["due"]) > today

    token = (await auth_client.post("/api/calendar/feed")).json()["token"]
    body = (await auth_client.get(f"/api/calendar/{token}.ics")).text
    assert "RRULE:FREQ=WEEKLY;INTERVAL=1" in body

    bad = dict(task, repeat={"every": 0, "unit": "week"})
    sheet = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()
    sheet["content"]["topics"]["t_a"]["task"] = bad
    res = await auth_client.put(
        f"/api/sheets/{sheet_id}", json={"content": sheet["content"], "revision": sheet["revision"]}
    )
    assert res.status_code == 422


def test_next_dates() -> None:
    from datetime import date

    from app.services.recurrence import roll, step

    assert step(date(2026, 1, 31), 1, "month") == date(2026, 2, 28)
    assert step(date(2024, 2, 29), 1, "year") == date(2025, 2, 28)
    assert step(date(2026, 12, 30), 3, "day") == date(2027, 1, 2)
    # Left overdue for weeks: comes back once, on the first date that isn't past.
    task = {"due": "2026-01-05", "repeat": {"every": 1, "unit": "week"}, "done": True}
    assert roll(task, date(2026, 2, 1))["due"] == "2026-02-02"
    # Monthly on the 31st stays on the 31st where the month has one.
    task = {"due": "2026-01-31", "repeat": {"every": 1, "unit": "month"}}
    assert roll(task, date(2026, 3, 15))["due"] == "2026-03-31"
