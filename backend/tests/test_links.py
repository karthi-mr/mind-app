from typing import Any

from httpx import AsyncClient

from tests.conftest import register
from tests.test_sheets import _new_map, _with_child


async def _save_child(client: AsyncClient, sheet_id: str, **topic: Any) -> None:
    sheet = (await client.get(f"/api/sheets/{sheet_id}")).json()
    content = _with_child(sheet["content"], topic.pop("title", "Child"))
    content["topics"]["t_c1"].update(topic)
    res = await client.put(
        f"/api/sheets/{sheet_id}", json={"content": content, "revision": sheet["revision"]}
    )
    assert res.status_code == 200, res.text


async def test_backlinks_list_topics_that_link_to_a_map(auth_client: AsyncClient) -> None:
    target, _ = await _new_map(auth_client, "Budget")
    source, source_sheet = await _new_map(auth_client, "Trip")
    await _save_child(
        auth_client, source_sheet, title="See budget", hyperlink={"kind": "map", "target": target}
    )
    hits = (await auth_client.get(f"/api/maps/{target}/backlinks")).json()
    assert [(h["map_id"], h["topic_id"], h["text"]) for h in hits] == [
        (source, "t_c1", "See budget")
    ]
    assert (await auth_client.get(f"/api/maps/{source}/backlinks")).json() == []
    # A map in the trash no longer counts as linking.
    await auth_client.post(f"/api/maps/{source}/trash")
    assert (await auth_client.get(f"/api/maps/{target}/backlinks")).json() == []


async def test_labels_are_counted_and_searchable_across_maps(auth_client: AsyncClient) -> None:
    _, first = await _new_map(auth_client, "One")
    second_map, second = await _new_map(auth_client, "Two")
    await _save_child(auth_client, first, title="Draft", labels=["urgent", "later"])
    await _save_child(auth_client, second, title="Call", labels=["urgent"])
    counts = (await auth_client.get("/api/labels")).json()
    assert counts[0] == {"label": "urgent", "count": 2, "maps": 2}
    assert {"label": "later", "count": 1, "maps": 1} in counts
    hits = (await auth_client.get("/api/labels/topics", params={"label": "urgent"})).json()
    assert sorted(h["text"] for h in hits) == ["Call", "Draft"]
    assert all(h["topic_id"] == "t_c1" for h in hits)
    assert any(h["map_id"] == second_map for h in hits)


async def test_links_and_labels_stay_private(auth_client: AsyncClient, client: AsyncClient) -> None:
    target, _ = await _new_map(auth_client, "Mine")
    _, sheet = await _new_map(auth_client, "Mine too")
    await _save_child(auth_client, sheet, labels=["secret"])
    await register(client, "other@example.com")
    assert (await client.get(f"/api/maps/{target}/backlinks")).status_code == 404
    assert (await client.get("/api/labels")).json() == []
    assert (await client.get("/api/labels/topics", params={"label": "secret"})).json() == []
