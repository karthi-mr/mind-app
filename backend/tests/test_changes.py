"""Change history: recording, merging per person, describing, and undoing one change."""

import copy
from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.services.changes import diff_content, merge_diffs, repair, undo
from app.services.map_ops import validated
from tests.conftest import register
from tests.test_sheets import _new_map


@pytest.fixture
async def other() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        await register(c, "friend@example.com")
        yield c


def _topic(tid: str, title: str, parent: str | None, root: dict[str, Any]) -> dict[str, Any]:
    return {**root, "id": tid, "title": title, "parentId": parent, "children": []}


def _add(content: dict[str, Any], tid: str, title: str, parent: str | None = None) -> None:
    topics = content["topics"]
    parent = parent or content["rootTopicId"]
    topics[tid] = _topic(tid, title, parent, topics[content["rootTopicId"]])
    topics[parent]["children"] = [*topics[parent]["children"], tid]


async def _sheet(client: AsyncClient, sheet_id: str) -> dict[str, Any]:
    return dict((await client.get(f"/api/sheets/{sheet_id}")).json())


async def _put(client: AsyncClient, sheet_id: str, content: dict[str, Any], rev: int) -> int:
    res = await client.put(f"/api/sheets/{sheet_id}", json={"content": content, "revision": rev})
    assert res.status_code == 200, res.text
    return int(res.json()["revision"])


async def test_history_merges_per_person_and_undoes_one_change(
    auth_client: AsyncClient, other: AsyncClient
) -> None:
    map_id, sheet_id = await _new_map(auth_client)
    await auth_client.post(
        f"/api/maps/{map_id}/members", json={"email": "friend@example.com", "role": "editor"}
    )
    sheet = await _sheet(auth_client, sheet_id)
    content = sheet["content"]
    _add(content, "t_a", "Alpha")
    rev = await _put(auth_client, sheet_id, content, sheet["revision"])
    _add(content, "t_b", "Beta")
    rev = await _put(auth_client, sheet_id, content, rev)  # merged into the same change

    sheet = await _sheet(other, sheet_id)
    theirs = sheet["content"]
    _add(theirs, "t_c", "Gamma", "t_a")
    theirs["topics"]["t_b"]["title"] = "Beta 2"
    rev = await _put(other, sheet_id, theirs, sheet["revision"])

    history = (await auth_client.get(f"/api/maps/{map_id}/changes")).json()
    assert [(h["user_name"], h["added"], h["edited"]) for h in history] == [
        ("Me", 1, 1),
        ("Me", 2, 0),
    ]
    assert sorted(history[0]["items"]) == ["Added “Gamma”", "Renamed “Beta” to “Beta 2”"]
    assert sorted(history[1]["items"]) == ["Added “Alpha”", "Added “Beta”"]
    assert history[0]["can_undo"] and history[0]["sheet_title"] == "Sheet 1"

    # Undo my change (Alpha, Beta): Gamma, added under Alpha later, moves up a level, and the
    # friend's rename of Beta is theirs, so Beta goes (it was added by my change) with it.
    res = await auth_client.post(f"/api/maps/{map_id}/changes/{history[1]['id']}/undo")
    assert res.status_code == 200, res.text
    after = (await _sheet(auth_client, sheet_id))["content"]
    root = after["topics"][after["rootTopicId"]]
    assert root["children"] == ["t_c"]
    assert after["topics"]["t_c"]["parentId"] == after["rootTopicId"]
    assert "t_a" not in after["topics"] and "t_b" not in after["topics"]

    history = (await auth_client.get(f"/api/maps/{map_id}/changes")).json()
    assert history[0]["is_undo"] and history[0]["removed"] == 2
    assert history[2]["undone_by"] == "Me" and not history[2]["can_undo"]
    res = await auth_client.post(f"/api/maps/{map_id}/changes/{history[2]['id']}/undo")
    assert res.status_code == 409
    # Undoing the undo brings them back.
    res = await auth_client.post(f"/api/maps/{map_id}/changes/{history[0]['id']}/undo")
    assert res.status_code == 200, res.text
    back = (await _sheet(auth_client, sheet_id))["content"]
    assert {"t_a", "t_b", "t_c"} <= set(back["topics"])


async def test_viewers_see_history_but_cannot_undo(
    auth_client: AsyncClient, other: AsyncClient
) -> None:
    map_id, sheet_id = await _new_map(auth_client)
    await auth_client.post(
        f"/api/maps/{map_id}/members", json={"email": "friend@example.com", "role": "viewer"}
    )
    sheet = await _sheet(auth_client, sheet_id)
    _add(sheet["content"], "t_a", "Alpha")
    await _put(auth_client, sheet_id, sheet["content"], sheet["revision"])
    history = (await other.get(f"/api/maps/{map_id}/changes")).json()
    assert len(history) == 1 and not history[0]["can_undo"]
    res = await other.post(f"/api/maps/{map_id}/changes/{history[0]['id']}/undo")
    assert res.status_code == 403
    outsider_map, _ = await _new_map(other, "Theirs")
    res = await auth_client.get(f"/api/maps/{outsider_map}/changes")
    assert res.status_code == 404


async def test_task_ticks_are_recorded(auth_client: AsyncClient) -> None:
    map_id, sheet_id = await _new_map(auth_client)
    sheet = await _sheet(auth_client, sheet_id)
    _add(sheet["content"], "t_a", "Ship")
    sheet["content"]["topics"]["t_a"]["task"] = {"done": False, "progress": 0}
    await _put(auth_client, sheet_id, sheet["content"], sheet["revision"])
    await auth_client.patch(f"/api/tasks/{sheet_id}/t_a", json={"done": True})
    history = (await auth_client.get(f"/api/maps/{map_id}/changes")).json()
    # Same person within five minutes: one change, which adds a finished task.
    assert len(history) == 1 and history[0]["items"] == ["Added “Ship”"]


def test_merge_drops_edits_that_cancel_out() -> None:
    base = {"rootTopicId": "r", "topics": {"r": {"id": "r", "title": "R", "children": []}}}
    edited = copy.deepcopy(base)
    edited["topics"]["r"]["title"] = "R2"
    assert merge_diffs(diff_content(base, edited), diff_content(edited, base)) == {}


async def test_undo_skips_parts_changed_since(auth_client: AsyncClient) -> None:
    _, sheet_id = await _new_map(auth_client)
    content = (await _sheet(auth_client, sheet_id))["content"]
    _add(content, "t_a", "Alpha")
    before = copy.deepcopy(content)
    content["topics"]["t_a"]["title"] = "Alpha 2"
    change = diff_content(before, content)
    content["topics"]["t_a"]["title"] = "Alpha 3"  # changed again since
    undone, skipped = undo(content, change)
    assert undone["topics"]["t_a"]["title"] == "Alpha 3" and skipped == 1


async def test_repair_fixes_moves_loops_and_dangling_links(auth_client: AsyncClient) -> None:
    _, sheet_id = await _new_map(auth_client)
    content = (await _sheet(auth_client, sheet_id))["content"]
    root = content["rootTopicId"]
    _add(content, "t_a", "A")
    _add(content, "t_b", "B", "t_a")
    content["relationships"] = [{"id": "r1", "from": "t_a", "to": "gone"}]
    content["boundaries"] = [{"id": "b1", "parentId": root, "range": [0, 5]}]
    # A loop: A under B under A, and nobody lists A as a child.
    content["topics"]["t_a"]["parentId"] = "t_b"
    content["topics"]["t_b"]["children"] = ["t_a"]
    content["topics"][root]["children"] = []
    repair(content)
    validated(content)  # a valid sheet again
    assert content["relationships"] == []
    assert content["boundaries"][0]["range"] == [0, 0]
    reachable = content["topics"][root]["children"]
    assert len(reachable) == 1


async def test_activity_across_maps(auth_client: AsyncClient, other: AsyncClient) -> None:
    shared, shared_sheet = await _new_map(auth_client, "Shared")
    await auth_client.post(
        f"/api/maps/{shared}/members", json={"email": "friend@example.com", "role": "editor"}
    )
    private, private_sheet = await _new_map(auth_client, "Private")
    for client, sheet_id, tid in (
        (auth_client, private_sheet, "t_p"),
        (auth_client, shared_sheet, "t_me"),
        (other, shared_sheet, "t_them"),
    ):
        sheet = await _sheet(client, sheet_id)
        _add(sheet["content"], tid, tid.upper())
        await _put(client, sheet_id, sheet["content"], sheet["revision"])

    mine = (await auth_client.get("/api/activity")).json()
    assert [(a["map_title"], a["user_name"]) for a in mine] == [
        ("Shared", "Me"),
        ("Shared", "Me"),
        ("Private", "Me"),
    ]
    assert mine[0]["items"] == ["Added “T_THEM”"] and not mine[0]["can_undo"]
    # The friend sees only the map shared with them.
    theirs = (await other.get("/api/activity")).json()
    assert {a["map_title"] for a in theirs} == {"Shared"}
    others = (await other.get("/api/activity", params={"others_only": "true"})).json()
    assert [a["items"] for a in others] == [["Added “T_ME”"]]
    older = (
        await auth_client.get("/api/activity", params={"before": mine[0]["updated_at"]})
    ).json()
    assert len(older) == 2
