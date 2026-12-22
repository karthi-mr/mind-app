import asyncio
import io
import json
import zipfile
from collections.abc import Iterator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select

from app import cli
from app.db import SessionLocal
from app.main import app
from app.models import Map, User
from app.storage import LocalStorage, get_storage
from tests.conftest import register


@pytest.fixture(autouse=True)
def _tmp_storage(tmp_path: Path) -> Iterator[Path]:
    app.dependency_overrides[get_storage] = lambda: LocalStorage(str(tmp_path))
    yield tmp_path
    app.dependency_overrides.pop(get_storage, None)


def _has_files(root: Path) -> bool:
    return any(p.is_file() for p in root.rglob("*"))


def other_client() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def test_profile_name_and_email(auth_client: AsyncClient) -> None:
    res = await auth_client.patch("/api/auth/me", json={"display_name": "  New Name "})
    assert res.json()["display_name"] == "New Name"
    # Changing the email needs the current password.
    res = await auth_client.patch("/api/auth/me", json={"email": "new@example.com"})
    assert res.status_code == 403
    res = await auth_client.patch(
        "/api/auth/me", json={"email": "NEW@example.com", "current_password": "correct-horse"}
    )
    assert res.json()["email"] == "new@example.com"
    async with other_client() as c:
        await register(c, "taken@example.com")
    res = await auth_client.patch(
        "/api/auth/me", json={"email": "taken@example.com", "current_password": "correct-horse"}
    )
    assert res.status_code == 409


async def test_password_change_signs_out_other_sessions(auth_client: AsyncClient) -> None:
    async with other_client() as laptop:
        await laptop.post(
            "/api/auth/login", json={"email": "me@example.com", "password": "correct-horse"}
        )
        assert (await laptop.get("/api/auth/me")).status_code == 200
        bad = await auth_client.post(
            "/api/auth/password",
            json={"current_password": "wrong", "new_password": "another-horse"},
        )
        assert bad.status_code == 403
        res = await auth_client.post(
            "/api/auth/password",
            json={"current_password": "correct-horse", "new_password": "another-horse"},
        )
        assert res.status_code == 200
        # This session got fresh cookies; the other one is out, refresh included.
        assert (await auth_client.get("/api/auth/me")).status_code == 200
        assert (await laptop.get("/api/auth/me")).status_code == 401
        assert (await laptop.post("/api/auth/refresh")).status_code == 401
    login = await auth_client.post(
        "/api/auth/login", json={"email": "me@example.com", "password": "another-horse"}
    )
    assert login.status_code == 200


async def test_sign_out_everywhere(auth_client: AsyncClient) -> None:
    async with other_client() as laptop:
        await laptop.post(
            "/api/auth/login", json={"email": "me@example.com", "password": "correct-horse"}
        )
        assert (await auth_client.post("/api/auth/logout-all")).status_code == 204
        assert (await laptop.get("/api/auth/me")).status_code == 401
    assert (await auth_client.get("/api/auth/me")).status_code == 401


async def test_export_everything_as_zip(auth_client: AsyncClient) -> None:
    keep = (await auth_client.post("/api/maps", json={"title": "Plans"})).json()["id"]
    await auth_client.post("/api/maps", json={"title": "Plans"})
    gone = (await auth_client.post("/api/maps", json={"title": "Old"})).json()["id"]
    await auth_client.post(f"/api/maps/{gone}/trash")
    up = await auth_client.post(
        f"/api/maps/{keep}/attachments", files={"file": ("note.txt", b"hello", "text/plain")}
    )
    assert up.status_code == 201
    res = await auth_client.get("/api/auth/export")
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/zip"
    zf = zipfile.ZipFile(io.BytesIO(res.content))
    names = set(zf.namelist())
    assert {"maps/Plans.mindforge.json", "maps/Plans (2).mindforge.json"} <= names
    assert "maps/Trash/Old.mindforge.json" in names
    assert zf.read("files/Plans/note.txt") == b"hello"
    index = json.loads(zf.read("index.json"))
    assert len(index["maps"]) == 3
    # Each map file imports back.
    data = zf.read("maps/Plans.mindforge.json")
    back = await auth_client.post(
        "/api/import", files={"file": ("Plans.json", data, "application/json")}
    )
    assert back.status_code == 201, back.text


async def test_delete_account_removes_everything(
    auth_client: AsyncClient, _tmp_storage: Path
) -> None:
    map_id = (await auth_client.post("/api/maps", json={"title": "Mine"})).json()["id"]
    await auth_client.post(
        f"/api/maps/{map_id}/attachments", files={"file": ("a.txt", b"x", "text/plain")}
    )
    assert _has_files(_tmp_storage)
    bad = await auth_client.post("/api/auth/delete", json={"password": "nope"})
    assert bad.status_code == 403
    assert (
        await auth_client.post("/api/auth/delete", json={"password": "correct-horse"})
    ).status_code == 204
    assert (await auth_client.get("/api/auth/me")).status_code == 401
    async with SessionLocal() as session:
        assert await session.scalar(select(func.count()).select_from(User)) == 0
        assert await session.scalar(select(func.count()).select_from(Map)) == 0
    assert not _has_files(_tmp_storage)


async def test_set_password_command(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    await register(client)
    monkeypatch.setattr("sys.stdin", io.StringIO("brand-new-pass\n"))
    await asyncio.to_thread(cli.main, ["set-password", "--email", "ME@example.com"])
    assert "Password changed" in capsys.readouterr().out
    # The old session is signed out; the new password works.
    assert (await client.get("/api/auth/me")).status_code == 401
    res = await client.post(
        "/api/auth/login", json={"email": "me@example.com", "password": "brand-new-pass"}
    )
    assert res.status_code == 200
    monkeypatch.setattr("sys.stdin", io.StringIO("brand-new-pass\n"))
    with pytest.raises(SystemExit, match="No account"):
        await asyncio.to_thread(cli.main, ["set-password", "--email", "nobody@example.com"])
