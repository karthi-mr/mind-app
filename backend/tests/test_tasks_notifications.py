"""My tasks across maps, the notification bell, comment threads and capture announcements."""

import uuid
from typing import Any

from httpx import AsyncClient

from app.services.live import Peer, rooms
from tests.test_members import _FakeSocket, _share, other  # noqa: F401 - fixture
from tests.test_sheets import _new_map


async def _put(client: AsyncClient, sheet_id: str, edit: Any) -> Any:
    sheet = (await client.get(f"/api/sheets/{sheet_id}")).json()
    content = sheet["content"]
    edit(content)
    res = await client.put(
        f"/api/sheets/{sheet_id}", json={"content": content, "revision": sheet["revision"]}
    )
    assert res.status_code == 200, res.text
    return content


def _add_tasks(*tasks: tuple[str, str, dict[str, Any]]) -> Any:
    """Children of the central topic, each (id, title, task)."""

    def edit(content: dict[str, Any]) -> None:
        root = content["topics"][content["rootTopicId"]]
        for topic_id, title, task in tasks:
            content["topics"][topic_id] = {
                **root,
                "id": topic_id,
                "title": title,
                "parentId": root["id"],
                "children": [],
                "task": {"done": False, **task},
            }
            root["children"].append(topic_id)

    return edit


async def test_tasks_from_own_and_shared_maps_soonest_first(
    auth_client: AsyncClient,
    other: AsyncClient,  # noqa: F811
) -> None:
    mine, mine_sheet = await _new_map(auth_client, "Mine")
    await _put(
        auth_client,
        mine_sheet,
        _add_tasks(
            ("t_a", "No date", {}),
            ("t_b", "Late", {"due": "2026-12-01", "assignee": "Me"}),
            ("t_c", "Finished", {"due": "2026-11-01", "done": True}),
        ),
    )
    theirs, theirs_sheet = await _new_map(other, "Theirs")
    await _put(other, theirs_sheet, _add_tasks(("t_d", "Review", {"due": "2026-12-10"})))
    await other.post(
        f"/api/maps/{theirs}/members", json={"email": "me@example.com", "role": "viewer"}
    )

    tasks = (await auth_client.get("/api/tasks")).json()
    assert [(t["title"], t["map_title"], t["due"], t["can_edit"]) for t in tasks] == [
        ("Late", "Mine", "2026-12-01", True),
        ("Review", "Theirs", "2026-12-10", False),
        ("No date", "Mine", None, True),
    ]
    assert tasks[0]["assignee"] == "Me"
    assert tasks[0]["sheet_id"] == mine_sheet and tasks[0]["topic_id"] == "t_b"
    everything = (await auth_client.get("/api/tasks", params={"include_done": True})).json()
    assert [t["title"] for t in everything][0] == "Finished"

    # A trashed map's tasks go away.
    await auth_client.post(f"/api/maps/{mine}/trash")
    assert [t["title"] for t in (await auth_client.get("/api/tasks")).json()] == ["Review"]


async def test_ticking_a_task_done_saves_and_tells_open_editors(
    auth_client: AsyncClient,
) -> None:
    map_id, sheet_id = await _new_map(auth_client)
    await _put(auth_client, sheet_id, _add_tasks(("t_x", "Write", {"progress": 40})))
    before = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["revision"]
    watcher = _FakeSocket()
    rooms.join(
        uuid.UUID(map_id),
        Peer("watcher", uuid.uuid4(), "X", "#000", "editor", watcher),  # type: ignore[arg-type]
    )
    try:
        res = await auth_client.patch(f"/api/tasks/{sheet_id}/t_x", json={"done": True})
        assert res.status_code == 200, res.text
        assert res.json()["revision"] == before + 1
        assert watcher.sent == [{"type": "saved", "sheetId": sheet_id, "revision": before + 1}]
    finally:
        rooms.leave(uuid.UUID(map_id), "watcher")
    task = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["content"]["topics"]["t_x"][
        "task"
    ]
    assert task == {**task, "done": True, "progress": 100}
    assert (await auth_client.get("/api/tasks")).json() == []

    undone = await auth_client.patch(f"/api/tasks/{sheet_id}/t_x", json={"done": False})
    assert undone.status_code == 200
    # Not a task, or no such topic.
    root = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["content"]["rootTopicId"]
    assert (
        await auth_client.patch(f"/api/tasks/{sheet_id}/{root}", json={"done": True})
    ).status_code == 404
    assert (
        await auth_client.patch(f"/api/tasks/{sheet_id}/nope", json={"done": True})
    ).status_code == 404


async def test_viewers_and_strangers_cannot_tick_tasks(
    auth_client: AsyncClient,
    other: AsyncClient,  # noqa: F811
) -> None:
    map_id, sheet_id = await _new_map(auth_client)
    await _put(auth_client, sheet_id, _add_tasks(("t_x", "Write", {})))
    assert (await other.patch(f"/api/tasks/{sheet_id}/t_x", json={"done": True})).status_code == 404
    await _share(auth_client, map_id, "viewer")
    res = await other.patch(f"/api/tasks/{sheet_id}/t_x", json={"done": True})
    assert res.status_code in (403, 404)
    await _share_role(auth_client, map_id, other, "editor")
    assert (await other.patch(f"/api/tasks/{sheet_id}/t_x", json={"done": True})).status_code == 200


async def _share_role(owner: AsyncClient, map_id: str, who: AsyncClient, role: str) -> None:
    me = (await who.get("/api/auth/me")).json()["id"]
    res = await owner.patch(f"/api/maps/{map_id}/members/{me}", json={"role": role})
    assert res.status_code == 200, res.text


def _comment(cid: str, text: str, mentions: list[str], **extra: Any) -> Any:
    def edit(content: dict[str, Any]) -> None:
        root = content["topics"][content["rootTopicId"]]
        root["comments"] = [
            *root.get("comments", []),
            {
                "id": cid,
                "text": text,
                "createdAt": "2026-12-22T10:00:00Z",
                "authorName": "Me",
                "mentions": mentions,
                **extra,
            },
        ]

    return edit


async def test_shares_and_new_mentions_notify_once(
    auth_client: AsyncClient,
    other: AsyncClient,  # noqa: F811
) -> None:
    map_id, sheet_id = await _new_map(auth_client, "Plan")
    await _share(auth_client, map_id)
    friend = (await other.get("/api/auth/me")).json()["id"]
    me = (await auth_client.get("/api/auth/me")).json()["id"]

    await _put(auth_client, sheet_id, _comment("c1", "@Friend look", [friend]))
    # Saving again, or mentioning yourself, adds nothing.
    await _put(auth_client, sheet_id, _comment("c2", "note to self @Me", [me]))
    await _put(auth_client, sheet_id, lambda c: None)

    bell = (await other.get("/api/notifications")).json()
    assert bell["unread"] == 2
    assert [(n["kind"], n["actor_name"], n["map_title"]) for n in bell["items"]] == [
        ("mention", "Me", "Plan"),
        ("shared", "Me", "Plan"),
    ]
    mention = bell["items"][0]
    assert mention["text"] == "@Friend look"
    assert mention["sheet_id"] == sheet_id and mention["topic_id"]
    assert bell["items"][1]["text"] == "Plan · you can edit"
    assert (await auth_client.get("/api/notifications")).json() == {"items": [], "unread": 0}

    res = await other.post("/api/notifications/read", json={"ids": [mention["id"]]})
    assert res.status_code == 204
    after = (await other.get("/api/notifications")).json()
    assert after["unread"] == 1 and after["items"][0]["read"] is True
    await other.post("/api/notifications/read", json={})
    assert (await other.get("/api/notifications")).json()["unread"] == 0

    # Once the map is trashed its notifications are hidden.
    await auth_client.post(f"/api/maps/{map_id}/trash")
    assert (await other.get("/api/notifications")).json()["items"] == []


async def test_mentions_of_people_without_access_are_ignored(
    auth_client: AsyncClient,
    other: AsyncClient,  # noqa: F811
) -> None:
    _, sheet_id = await _new_map(auth_client)
    stranger = (await other.get("/api/auth/me")).json()["id"]
    await _put(auth_client, sheet_id, _comment("c1", "@Stranger hi", [stranger]))
    assert (await other.get("/api/notifications")).json()["unread"] == 0


async def test_comment_replies_and_resolved_threads_are_kept(auth_client: AsyncClient) -> None:
    _, sheet_id = await _new_map(auth_client)
    await _put(auth_client, sheet_id, _comment("c1", "Is this right?", [], resolved=True))
    await _put(auth_client, sheet_id, _comment("c2", "Yes", [], replyTo="c1"))
    content = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["content"]
    comments = content["topics"][content["rootTopicId"]]["comments"]
    assert [(c["id"], c.get("replyTo"), c.get("resolved")) for c in comments] == [
        ("c1", None, True),
        ("c2", "c1", False),
    ]


async def test_quick_capture_tells_open_editors(auth_client: AsyncClient) -> None:
    made = (await auth_client.post("/api/maps", json={"title": "Trip"})).json()
    watcher = _FakeSocket()
    rooms.join(
        uuid.UUID(made["id"]),
        Peer("watcher", uuid.uuid4(), "X", "#000", "editor", watcher),  # type: ignore[arg-type]
    )
    try:
        res = await auth_client.post("/api/capture", json={"text": "Pack", "map_id": made["id"]})
        assert res.status_code in (200, 201), res.text
        assert [m["type"] for m in watcher.sent] == ["saved"]
    finally:
        rooms.leave(uuid.UUID(made["id"]), "watcher")


async def test_tasks_of_one_team_and_handing_one_over(
    auth_client: AsyncClient,
    other: AsyncClient,  # noqa: F811
) -> None:
    team = (await auth_client.post("/api/teams", json={"name": "Crew"})).json()["id"]
    ours, sheet = await _new_map(auth_client, "Ours")
    moved = await auth_client.patch(f"/api/maps/{ours}", json={"team_id": team})
    assert moved.status_code == 200, moved.text
    await _put(auth_client, sheet, _add_tasks(("t_a", "Paint", {"assignee": "Asha"})))
    _, private = await _new_map(auth_client, "Private")
    await _put(auth_client, private, _add_tasks(("t_b", "Dentist", {})))

    listed = (await auth_client.get(f"/api/tasks?team_id={team}")).json()
    assert [t["title"] for t in listed] == ["Paint"]
    assert len((await auth_client.get("/api/tasks")).json()) == 2
    # Someone outside the team sees none of it.
    assert (await other.get(f"/api/tasks?team_id={team}")).json() == []

    async def assignee() -> Any:
        return (await auth_client.get(f"/api/tasks?team_id={team}")).json()[0]["assignee"]

    url = f"/api/tasks/{sheet}/t_a"
    assert (await auth_client.patch(url, json={"assignee": " Ravi "})).status_code == 200
    assert await assignee() == "Ravi"
    assert (await auth_client.patch(url, json={"assignee": ""})).status_code == 200
    assert await assignee() is None
    assert (await auth_client.patch(url, json={})).status_code == 422
    assert (await other.patch(url, json={"assignee": "Me"})).status_code == 404
