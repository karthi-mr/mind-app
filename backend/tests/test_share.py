"""Phase 9: read-only share links and the public viewer endpoints."""

from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import update

from app.config import get_settings
from app.db import SessionLocal
from app.main import app
from app.models import ShareLink
from app.services import map_ops
from app.services.rate_limit import auth_limiter
from app.storage import LocalStorage, get_storage
from tests.conftest import register

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture(autouse=True)
def _tmp_storage(tmp_path: Path) -> Iterator[Path]:
    app.dependency_overrides[get_storage] = lambda: LocalStorage(str(tmp_path))
    auth_limiter.reset()
    yield tmp_path
    app.dependency_overrides.pop(get_storage, None)


async def _map_with_sheet(client: AsyncClient) -> tuple[str, dict[str, Any]]:
    created = (await client.post("/api/maps", json={"title": "Plan"})).json()
    sheets = (await client.get(f"/api/maps/{created['id']}/sheets")).json()
    sheet = (await client.get(f"/api/sheets/{sheets[0]['id']}")).json()
    return created["id"], sheet


async def _share(client: AsyncClient, map_id: str, **body: Any) -> dict[str, Any]:
    res = await client.post(f"/api/maps/{map_id}/shares", json=body)
    assert res.status_code == 201, res.text
    return dict(res.json())


async def _logout(client: AsyncClient) -> None:
    await client.post("/api/auth/logout")
    client.cookies.clear()


async def test_create_list_and_view_a_share(client: AsyncClient) -> None:
    await register(client)
    map_id, _ = await _map_with_sheet(client)
    link = await _share(client, map_id)
    assert len(link["token"]) >= 40
    assert link["has_password"] is False and link["expires_at"] is None
    listed = (await client.get(f"/api/maps/{map_id}/shares")).json()
    assert [s["id"] for s in listed] == [link["id"]]

    await _logout(client)
    public = await client.get(f"/api/public/{link['token']}")
    assert public.status_code == 200
    body = public.json()
    assert body["title"] == "Plan"
    assert body["sheets"][0]["content"]["topics"]["t_root"]["title"] == "Plan"


async def test_public_view_hides_comments_and_serves_images_through_the_link(
    client: AsyncClient,
) -> None:
    await register(client)
    map_id, sheet = await _map_with_sheet(client)
    upload = await client.post(
        f"/api/maps/{map_id}/attachments", files={"file": ("pic.png", PNG, "image/png")}
    )
    assert upload.status_code == 201, upload.text
    attachment = upload.json()["id"]
    content = sheet["content"]
    root = content["topics"]["t_root"]
    root["image"] = {
        "src": f"/api/attachments/{attachment}",
        "width": 40,
        "height": 40,
        "attachmentId": attachment,
        "placement": "top",
    }
    root["comments"] = [
        {"id": "c1", "text": "private thought", "createdAt": "2026-01-01T00:00:00Z"}
    ]
    saved = await client.put(
        f"/api/sheets/{sheet['id']}", json={"content": content, "revision": sheet["revision"]}
    )
    assert saved.status_code == 200, saved.text
    link = await _share(client, map_id)
    other_map, _ = await _map_with_sheet(client)
    other = await client.post(
        f"/api/maps/{other_map}/attachments", files={"file": ("x.png", PNG, "image/png")}
    )

    await _logout(client)
    token = link["token"]
    public_root = (await client.get(f"/api/public/{token}")).json()["sheets"][0]["content"][
        "topics"
    ]["t_root"]
    assert public_root["comments"] == []
    assert public_root["image"]["src"] == f"/api/public/{token}/attachments/{attachment}"
    image = await client.get(public_root["image"]["src"])
    assert image.status_code == 200 and image.content == PNG
    # Only files of the shared map are reachable through the link.
    leak = await client.get(f"/api/public/{token}/attachments/{other.json()['id']}")
    assert leak.status_code == 404


async def test_password_protected_share(client: AsyncClient) -> None:
    await register(client)
    map_id, _ = await _map_with_sheet(client)
    link = await _share(client, map_id, password="open sesame")
    assert link["has_password"] is True
    await _logout(client)
    token = link["token"]

    locked = await client.get(f"/api/public/{token}")
    assert locked.status_code == 401
    assert locked.json()["error"]["code"] == "password_required"
    wrong = await client.post(f"/api/public/{token}/unlock", json={"password": "nope"})
    assert wrong.status_code == 401
    assert wrong.json()["error"]["code"] == "wrong_password"
    right = await client.post(f"/api/public/{token}/unlock", json={"password": "open sesame"})
    assert right.status_code == 204
    assert (await client.get(f"/api/public/{token}")).status_code == 200

    # The unlock is for this link only.
    await register(client, "again@example.com")
    second_map, _ = await _map_with_sheet(client)
    second = await _share(client, second_map, password="another one")
    await _logout(client)
    assert (await client.get(f"/api/public/{second['token']}")).status_code == 401


async def test_unlock_attempts_are_rate_limited(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "auth_rate_limit_per_minute", 3)
    await register(client)
    map_id, _ = await _map_with_sheet(client)
    token = (await _share(client, map_id, password="secret pass"))["token"]
    limit = get_settings().auth_rate_limit_per_minute
    codes = [
        (await client.post(f"/api/public/{token}/unlock", json={"password": "x"})).status_code
        for _ in range(limit + 1)
    ]
    assert set(codes[:limit]) == {401}
    assert codes[-1] == 429


async def test_revoked_expired_and_trashed_links_stop_working(client: AsyncClient) -> None:
    await register(client)
    map_id, _ = await _map_with_sheet(client)
    revoked = await _share(client, map_id)
    res = await client.delete(f"/api/shares/{revoked['id']}")
    assert res.status_code == 200 and res.json()["revoked_at"]
    expiring = await _share(client, map_id, expires_in_days=7)
    assert expiring["expires_at"]
    async with SessionLocal() as session:
        await session.execute(
            update(ShareLink)
            .where(ShareLink.token == expiring["token"])
            .values(expires_at=map_ops.now() - timedelta(minutes=1))
        )
        await session.commit()
    live = await _share(client, map_id)

    for token in (revoked["token"], expiring["token"], "no-such-token"):
        gone = await client.get(f"/api/public/{token}")
        assert gone.status_code == 404
        assert "isn't available" in gone.json()["error"]["message"]
    assert (await client.get(f"/api/public/{live['token']}")).status_code == 200
    await client.post(f"/api/maps/{map_id}/trash")
    assert (await client.get(f"/api/public/{live['token']}")).status_code == 404


async def test_shares_are_owner_only(client: AsyncClient) -> None:
    await register(client)
    map_id, _ = await _map_with_sheet(client)
    link = await _share(client, map_id)
    await register(client, "other@example.com")
    assert (await client.get(f"/api/maps/{map_id}/shares")).status_code == 404
    assert (await client.post(f"/api/maps/{map_id}/shares", json={})).status_code == 404
    assert (await client.delete(f"/api/shares/{link['id']}")).status_code == 404


async def test_share_validation(client: AsyncClient) -> None:
    await register(client)
    map_id, _ = await _map_with_sheet(client)
    short = await client.post(f"/api/maps/{map_id}/shares", json={"password": "abc"})
    assert short.status_code == 422
    too_long = await client.post(f"/api/maps/{map_id}/shares", json={"expires_in_days": 999})
    assert too_long.status_code == 422
