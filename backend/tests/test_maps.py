from httpx import AsyncClient
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Sheet
from tests.conftest import register


async def test_maps_require_auth(client: AsyncClient) -> None:
    assert (await client.get("/api/maps")).status_code == 401
    assert (await client.post("/api/maps", json={})).status_code == 401


async def test_list_starts_empty(auth_client: AsyncClient) -> None:
    res = await auth_client.get("/api/maps")
    assert res.status_code == 200
    assert res.json() == []


async def test_create_blank_map_creates_one_sheet(auth_client: AsyncClient) -> None:
    res = await auth_client.post("/api/maps", json={"title": "Ideas"})
    assert res.status_code == 201
    created = res.json()
    assert created["title"] == "Ideas"
    assert created["revision"] == 1

    async with SessionLocal() as session:
        sheets = (await session.scalars(select(Sheet))).all()
    assert len(sheets) == 1
    content = sheets[0].content
    assert content["schemaVersion"] == 1
    assert content["topics"][content["rootTopicId"]]["title"] == "Ideas"


async def test_list_search_and_sort(auth_client: AsyncClient) -> None:
    for title in ("Beta plan", "Alpha notes", "Gamma plan"):
        await auth_client.post("/api/maps", json={"title": title})
    titles = [m["title"] for m in (await auth_client.get("/api/maps?sort=title_asc")).json()]
    assert titles == ["Alpha notes", "Beta plan", "Gamma plan"]
    found = (await auth_client.get("/api/maps?q=PLAN&sort=title_desc")).json()
    assert [m["title"] for m in found] == ["Gamma plan", "Beta plan"]
    assert (await auth_client.get("/api/maps?view=trash")).json() == []


async def test_get_map_is_owner_only(client: AsyncClient) -> None:
    await register(client, email="a@example.com")
    map_id = (await client.post("/api/maps", json={"title": "Mine"})).json()["id"]
    assert (await client.get(f"/api/maps/{map_id}")).status_code == 200

    client.cookies.clear()
    await register(client, email="b@example.com")
    res = await client.get(f"/api/maps/{map_id}")
    assert res.status_code == 404
