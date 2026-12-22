"""Task due-date reminders and preferences saved on the account."""

from datetime import date

from httpx import AsyncClient

from app.db import SessionLocal
from app.services.reminders import send_due_reminders
from tests.test_members import other  # noqa: F401 - fixture
from tests.test_sheets import _new_map
from tests.test_tasks_notifications import _add_tasks, _put

TODAY = date(2026, 12, 22)


async def _remind() -> int:
    async with SessionLocal() as session:
        return await send_due_reminders(session, TODAY)


async def _bell(client: AsyncClient) -> list[dict[str, object]]:
    items: list[dict[str, object]] = (await client.get("/api/notifications")).json()["items"]
    return items


async def test_due_and_overdue_tasks_send_one_reminder_each(
    auth_client: AsyncClient,
    other: AsyncClient,  # noqa: F811
) -> None:
    map_id, sheet_id = await _new_map(auth_client, "Launch")
    await _put(
        auth_client,
        sheet_id,
        _add_tasks(
            ("t_today", "Ship it", {"due": "2026-12-22"}),
            ("t_late", "Write docs", {"due": "2026-12-20"}),
            ("t_old", "Ancient", {"due": "2026-11-01"}),
            ("t_future", "Later", {"due": "2026-12-30"}),
            ("t_done", "Finished", {"due": "2026-12-21", "done": True}),
            ("t_full", "All but ticked", {"due": "2026-12-21", "progress": 100}),
        ),
    )
    await auth_client.post(
        f"/api/maps/{map_id}/members", json={"email": "friend@example.com", "role": "viewer"}
    )

    assert await _remind() == 4  # two tasks, two people
    mine = await _bell(auth_client)
    assert sorted(str(n["text"]) for n in mine if n["kind"] == "due") == [
        "Ship it · due today",
        "Write docs · overdue by 2 days",
    ]
    reminder = next(n for n in mine if n["kind"] == "due")
    assert reminder["actor_name"] == "Reminder"
    assert reminder["map_id"] == map_id and reminder["sheet_id"] == sheet_id
    assert len([n for n in await _bell(other) if n["kind"] == "due"]) == 2

    # Running again sends nothing new.
    assert await _remind() == 0

    # Moving the due date reminds again, for the new date.
    def move(content: dict[str, dict[str, dict[str, object]]]) -> None:
        content["topics"]["t_late"]["task"] = {"done": False, "due": "2026-12-21"}

    await _put(auth_client, sheet_id, move)
    assert await _remind() == 2


async def test_reminders_can_be_turned_off_and_skip_trashed_maps(
    auth_client: AsyncClient,
) -> None:
    map_id, sheet_id = await _new_map(auth_client, "Plan")
    await _put(auth_client, sheet_id, _add_tasks(("t_a", "Call", {"due": "2026-12-22"})))
    res = await auth_client.patch("/api/auth/preferences", json={"task_reminders": False})
    assert res.json()["preferences"]["task_reminders"] is False
    assert await _remind() == 0

    await auth_client.patch("/api/auth/preferences", json={"task_reminders": True})
    await auth_client.post(f"/api/maps/{map_id}/trash")
    assert await _remind() == 0


async def test_preferences_are_saved_on_the_account(auth_client: AsyncClient) -> None:
    me = (await auth_client.get("/api/auth/me")).json()
    assert me["preferences"] == {"theme": None, "accent": None, "task_reminders": True}

    res = await auth_client.patch("/api/auth/preferences", json={"accent": "ocean"})
    assert res.status_code == 200
    res = await auth_client.patch("/api/auth/preferences", json={"theme": "dark"})
    assert res.json()["preferences"] == {"theme": "dark", "accent": "ocean", "task_reminders": True}
    me = (await auth_client.get("/api/auth/me")).json()
    assert me["preferences"]["accent"] == "ocean"

    bad = await auth_client.patch("/api/auth/preferences", json={"accent": "<script>"})
    assert bad.status_code == 422
    bad = await auth_client.patch("/api/auth/preferences", json={"theme": "purple"})
    assert bad.status_code == 422
