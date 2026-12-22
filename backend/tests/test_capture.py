from httpx import AsyncClient


async def _topics(client: AsyncClient, map_id: str) -> list[str]:
    sheet = (await client.get(f"/api/maps/{map_id}/sheets")).json()[0]
    content = (await client.get(f"/api/sheets/{sheet['id']}")).json()["content"]
    root = content["topics"][content["rootTopicId"]]
    return [content["topics"][c]["title"] for c in root["children"]]


async def test_capture_goes_to_an_inbox_map(auth_client: AsyncClient) -> None:
    res = await auth_client.post("/api/capture", json={"text": "- Call the venue\n\n* Book trains"})
    assert res.status_code == 201
    first = res.json()
    assert first["map_title"] == "Inbox"
    assert first["added"] == 2
    again = (await auth_client.post("/api/capture", json={"text": "Third idea"})).json()
    assert again["map_id"] == first["map_id"]
    assert await _topics(auth_client, first["map_id"]) == [
        "Call the venue",
        "Book trains",
        "Third idea",
    ]
    # Captured topics are searchable straight away.
    hits = (await auth_client.get("/api/search", params={"q": "venue"})).json()
    assert any(h["text"] == "Call the venue" for h in hits)


async def test_capture_into_a_chosen_map_bumps_its_revision(auth_client: AsyncClient) -> None:
    made = (await auth_client.post("/api/maps", json={"title": "Trip"})).json()
    res = await auth_client.post("/api/capture", json={"text": "Pack", "map_id": made["id"]})
    assert res.json()["map_title"] == "Trip"
    after = (await auth_client.get(f"/api/maps/{made['id']}")).json()
    assert after["revision"] == made["revision"] + 1
    assert await _topics(auth_client, made["id"]) == ["Pack"]


async def test_capture_rejects_blank_text_and_other_peoples_maps(
    auth_client: AsyncClient, client: AsyncClient
) -> None:
    assert (await auth_client.post("/api/capture", json={"text": "  \n - "})).status_code == 422
    other = "00000000-0000-0000-0000-000000000000"
    res = await auth_client.post("/api/capture", json={"text": "x", "map_id": other})
    assert res.status_code == 404
