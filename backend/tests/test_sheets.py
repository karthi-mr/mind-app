from typing import Any

from httpx import AsyncClient
from sqlalchemy import select

from app.db import SessionLocal
from app.models import TopicSearch
from tests.conftest import register


async def _new_map(client: AsyncClient, title: str = "Plan") -> tuple[str, str]:
    map_id = (await client.post("/api/maps", json={"title": title})).json()["id"]
    sheets = (await client.get(f"/api/maps/{map_id}/sheets")).json()
    return map_id, sheets[0]["id"]


def _with_child(content: dict[str, Any], title: str = "Child") -> dict[str, Any]:
    root = content["topics"][content["rootTopicId"]]
    child = {**root, "id": "t_c1", "title": title, "parentId": root["id"], "children": []}
    root["children"] = ["t_c1"]
    content["topics"]["t_c1"] = child
    return content


async def test_list_and_get_sheet(auth_client: AsyncClient) -> None:
    map_id, sheet_id = await _new_map(auth_client)
    listed = (await auth_client.get(f"/api/maps/{map_id}/sheets")).json()
    assert [s["title"] for s in listed] == ["Sheet 1"]
    assert "content" not in listed[0]

    sheet = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()
    assert sheet["revision"] == 1
    assert sheet["content"]["topics"]["t_root"]["title"] == "Plan"


async def test_save_bumps_revision_and_persists(auth_client: AsyncClient) -> None:
    map_id, sheet_id = await _new_map(auth_client)
    sheet = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()
    content = _with_child(sheet["content"])

    res = await auth_client.put(f"/api/sheets/{sheet_id}", json={"content": content, "revision": 1})
    assert res.status_code == 200, res.text
    assert res.json()["revision"] == 2

    again = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()
    assert again["revision"] == 2
    assert again["content"]["topics"]["t_c1"]["title"] == "Child"
    assert (await auth_client.get(f"/api/maps/{map_id}")).json()["revision"] == 2


async def test_stale_revision_conflicts(auth_client: AsyncClient) -> None:
    _, sheet_id = await _new_map(auth_client)
    content = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["content"]
    body = {"content": content, "revision": 1}
    assert (await auth_client.put(f"/api/sheets/{sheet_id}", json=body)).status_code == 200

    stale = await auth_client.put(f"/api/sheets/{sheet_id}", json=body)
    assert stale.status_code == 409
    err = stale.json()["error"]
    assert err["code"] == "revision_conflict"
    assert err["details"] == {"currentRevision": 2}


async def test_invalid_content_is_rejected(auth_client: AsyncClient) -> None:
    _, sheet_id = await _new_map(auth_client)
    content = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["content"]
    content["topics"]["t_root"]["children"] = ["ghost"]
    res = await auth_client.put(f"/api/sheets/{sheet_id}", json={"content": content, "revision": 1})
    assert res.status_code == 422


async def test_save_updates_search_index(auth_client: AsyncClient) -> None:
    _, sheet_id = await _new_map(auth_client, title="Roadmap")
    content = _with_child(
        (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["content"], "Quantum budget"
    )
    await auth_client.put(f"/api/sheets/{sheet_id}", json={"content": content, "revision": 1})
    async with SessionLocal() as session:
        rows = (await session.scalars(select(TopicSearch).order_by(TopicSearch.topic_id))).all()
    assert [(r.topic_id, r.plain_text) for r in rows] == [
        ("t_c1", "Quantum budget"),
        ("t_root", "Roadmap"),
    ]


async def test_sheets_are_owner_only(client: AsyncClient) -> None:
    await register(client, email="a@example.com")
    map_id, sheet_id = await _new_map(client)
    content = (await client.get(f"/api/sheets/{sheet_id}")).json()["content"]

    client.cookies.clear()
    await register(client, email="b@example.com")
    assert (await client.get(f"/api/maps/{map_id}/sheets")).status_code == 404
    assert (await client.get(f"/api/sheets/{sheet_id}")).status_code == 404
    res = await client.put(f"/api/sheets/{sheet_id}", json={"content": content, "revision": 1})
    assert res.status_code == 404


async def test_rename_and_star_map(auth_client: AsyncClient) -> None:
    map_id, _ = await _new_map(auth_client)
    res = await auth_client.patch(
        f"/api/maps/{map_id}", json={"title": " New name ", "is_starred": True}
    )
    assert res.status_code == 200
    assert res.json()["title"] == "New name"
    assert res.json()["is_starred"] is True
    assert (await auth_client.patch(f"/api/maps/{map_id}", json={"title": ""})).status_code == 422
