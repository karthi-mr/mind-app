"""Sharing maps with other users: roles, access, live notifications and @mentions."""

import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from app.db import SessionLocal
from app.main import app
from app.models import Attachment
from app.routers.live import _same_origin, clean_presence
from app.services.live import Peer, rooms
from tests.conftest import register
from tests.test_sheets import _new_map, _with_child


@pytest.fixture
async def other() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        await register(c, "friend@example.com")
        yield c


async def _share(owner: AsyncClient, map_id: str, role: str = "editor") -> Any:
    res = await owner.post(
        f"/api/maps/{map_id}/members", json={"email": "Friend@Example.com", "role": role}
    )
    assert res.status_code == 201, res.text
    return res.json()


async def _save(client: AsyncClient, sheet_id: str, title: str, headers: Any = None) -> Any:
    sheet = (await client.get(f"/api/sheets/{sheet_id}")).json()
    content = _with_child(sheet["content"], title)
    return await client.put(
        f"/api/sheets/{sheet_id}",
        json={"content": content, "revision": sheet["revision"]},
        headers=headers or {},
    )


async def test_editor_sees_and_saves_a_shared_map(
    auth_client: AsyncClient, other: AsyncClient
) -> None:
    map_id, sheet_id = await _new_map(auth_client, "Launch")
    assert (await other.get(f"/api/maps/{map_id}")).status_code == 404

    members = await _share(auth_client, map_id)
    assert [(m["email"], m["role"]) for m in members] == [
        ("me@example.com", "owner"),
        ("friend@example.com", "editor"),
    ]
    shared = (await other.get("/api/maps", params={"view": "shared"})).json()
    assert [(m["title"], m["role"], m["owner_name"]) for m in shared] == [
        ("Launch", "editor", "Me")
    ]
    assert (await other.get(f"/api/maps/{map_id}")).json()["role"] == "editor"
    assert (await auth_client.get(f"/api/maps/{map_id}")).json()["role"] == "owner"
    # Their own list of maps doesn't change.
    assert (await other.get("/api/maps")).json() == []

    assert (await _save(other, sheet_id, "From friend")).status_code == 200
    sheet = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()
    assert sheet["content"]["topics"]["t_c1"]["title"] == "From friend"
    # Shared maps show up in their search too.
    hits = (await other.get("/api/search", params={"q": "friend"})).json()
    assert [h["map_id"] for h in hits] == [map_id]
    # Map-level changes stay with the owner.
    assert (await other.patch(f"/api/maps/{map_id}", json={"title": "Mine"})).status_code == 404
    assert (await other.post(f"/api/maps/{map_id}/trash")).status_code == 404
    assert (await other.get(f"/api/maps/{map_id}/shares")).status_code == 404


async def test_viewer_can_read_but_not_change(auth_client: AsyncClient, other: AsyncClient) -> None:
    map_id, sheet_id = await _new_map(auth_client)
    await _share(auth_client, map_id, "viewer")
    assert (await other.get(f"/api/sheets/{sheet_id}")).status_code == 200
    res = await _save(other, sheet_id, "Nope")
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "read_only"
    assert (await other.post(f"/api/maps/{map_id}/sheets", json={})).status_code == 403
    # The owner can promote them.
    friend = (await other.get("/api/auth/me")).json()["id"]
    res = await auth_client.patch(f"/api/maps/{map_id}/members/{friend}", json={"role": "editor"})
    assert res.status_code == 200
    assert (await _save(other, sheet_id, "Now I can")).status_code == 200


async def test_sharing_rules(auth_client: AsyncClient, other: AsyncClient) -> None:
    map_id, _ = await _new_map(auth_client)
    res = await auth_client.post(
        f"/api/maps/{map_id}/members", json={"email": "nobody@example.com"}
    )
    assert (res.status_code, res.json()["error"]["code"]) == (404, "no_account")
    res = await auth_client.post(f"/api/maps/{map_id}/members", json={"email": "me@example.com"})
    assert res.status_code == 422
    await _share(auth_client, map_id)
    res = await auth_client.post(
        f"/api/maps/{map_id}/members", json={"email": "friend@example.com"}
    )
    assert res.status_code == 409
    # A member can't share further, but can see who's on the map.
    res = await other.post(f"/api/maps/{map_id}/members", json={"email": "me@example.com"})
    assert res.status_code == 403
    assert len((await other.get(f"/api/maps/{map_id}/members")).json()) == 2
    # Leaving takes the map away.
    friend = (await other.get("/api/auth/me")).json()["id"]
    assert (await other.delete(f"/api/maps/{map_id}/members/{friend}")).status_code == 204
    assert (await other.get(f"/api/maps/{map_id}")).status_code == 404
    # A trashed map is no longer shared.
    await _share(auth_client, map_id)
    await auth_client.post(f"/api/maps/{map_id}/trash")
    assert (await other.get(f"/api/maps/{map_id}")).status_code == 404


async def test_editor_uploads_belong_to_the_owner(
    auth_client: AsyncClient, other: AsyncClient
) -> None:
    map_id, _ = await _new_map(auth_client)
    await _share(auth_client, map_id)
    png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00"
        b"\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00"
        b"\x00\x00\x00IEND\xaeB`\x82"
    )
    res = await other.post(
        f"/api/maps/{map_id}/attachments", files={"file": ("dot.png", png, "image/png")}
    )
    assert res.status_code == 201, res.text
    attachment = res.json()["id"]
    assert (await auth_client.get(f"/api/attachments/{attachment}")).status_code == 200
    owner = (await auth_client.get("/api/auth/me")).json()["id"]
    async with SessionLocal() as session:
        row = await session.get(Attachment, uuid.UUID(attachment))
        assert row is not None
        assert str(row.user_id) == owner
        assert row.storage_key.startswith(f"{owner}/{map_id}/")


class _FakeSocket:
    def __init__(self) -> None:
        self.sent: list[dict[str, Any]] = []

    async def send_json(self, message: dict[str, Any]) -> None:
        self.sent.append(message)


async def test_saves_are_announced_to_everyone_else(auth_client: AsyncClient) -> None:
    map_id, sheet_id = await _new_map(auth_client)
    watcher, saver = _FakeSocket(), _FakeSocket()
    for client_id, sock in (("watcher", watcher), ("saver", saver)):
        rooms.join(
            uuid.UUID(map_id),
            Peer(client_id, uuid.uuid4(), "X", "#000", "editor", sock),  # type: ignore[arg-type]
        )
    try:
        res = await _save(auth_client, sheet_id, "Hi", headers={"X-Live-Client": "saver"})
        assert res.status_code == 200
        assert watcher.sent == [
            {"type": "saved", "sheetId": sheet_id, "revision": res.json()["revision"]}
        ]
        assert saver.sent == []  # not echoed back to the one who saved
        await auth_client.patch(f"/api/sheets/{sheet_id}", json={"title": "Renamed"})
        assert watcher.sent[-1] == {"type": "sheets"}
    finally:
        rooms.leave(uuid.UUID(map_id), "watcher")
        rooms.leave(uuid.UUID(map_id), "saver")


async def test_comment_mentions_are_listed_for_the_person_mentioned(
    auth_client: AsyncClient, other: AsyncClient
) -> None:
    map_id, sheet_id = await _new_map(auth_client, "Plan")
    await _share(auth_client, map_id)
    friend = (await other.get("/api/auth/me")).json()["id"]
    sheet = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()
    content = sheet["content"]
    content["topics"]["t_root"]["comments"] = [
        {
            "id": "c1",
            "text": "@Me can you check this?",
            "createdAt": "2026-12-22T10:00:00Z",
            "authorName": "Me",
            "mentions": [friend],
        }
    ]
    res = await auth_client.put(
        f"/api/sheets/{sheet_id}", json={"content": content, "revision": sheet["revision"]}
    )
    assert res.status_code == 200, res.text
    found = (await other.get("/api/mentions")).json()
    assert [(m["map_title"], m["topic_title"], m["author_name"]) for m in found] == [
        ("Plan", "Plan", "Me")
    ]
    assert (await auth_client.get("/api/mentions")).json() == []


def test_presence_is_cleaned() -> None:
    cleaned = clean_presence(
        {
            "sheetId": "s" * 100,
            "cursor": {"x": float("nan"), "y": 2},
            "selection": ["a", 3, "b"] + ["x"] * 100,
            "editing": {"evil": True},
            "extra": "dropped",
        }
    )
    assert cleaned["sheetId"] == "s" * 64
    assert cleaned["cursor"] is None
    assert cleaned["selection"][:2] == ["a", "b"] and len(cleaned["selection"]) == 50
    assert cleaned["editing"] is None
    assert "extra" not in cleaned
    assert clean_presence({"cursor": {"x": 1, "y": 2.5}})["cursor"] == {"x": 1.0, "y": 2.5}


def test_only_this_apps_pages_may_connect() -> None:
    class _Ws:
        def __init__(self, headers: dict[str, str]) -> None:
            self.headers = headers

    assert _same_origin(_Ws({"origin": "http://localhost:8090", "host": "localhost:8090"}))  # type: ignore[arg-type]
    assert _same_origin(  # behind nginx
        _Ws(
            {
                "origin": "http://localhost:8090",
                "host": "localhost",
                "x-forwarded-host": "localhost:8090",
            }
        )  # type: ignore[arg-type]
    )
    assert not _same_origin(_Ws({"origin": "https://evil.example", "host": "localhost:8090"}))  # type: ignore[arg-type]
