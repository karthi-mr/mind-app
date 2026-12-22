"""Administration: the first account is the administrator; accounts can be disabled."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.cli import main as cli
from app.config import get_settings
from app.main import app
from tests.conftest import register
from tests.test_sheets import _new_map


@pytest.fixture
async def other() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        await register(c, "friend@example.com")
        yield c


async def test_first_account_runs_the_server(auth_client: AsyncClient, other: AsyncClient) -> None:
    assert (await auth_client.get("/api/auth/me")).json()["is_admin"] is True
    assert (await other.get("/api/auth/me")).json()["is_admin"] is False
    assert (await other.get("/api/admin/stats")).status_code == 403
    assert (await other.get("/api/admin/users")).status_code == 403

    await _new_map(other, "Theirs")
    stats = (await auth_client.get("/api/admin/stats")).json()
    assert stats["users"] == 2 and stats["admins"] == 1 and stats["maps"] == 1
    users = (await auth_client.get("/api/admin/users")).json()
    assert [u["email"] for u in users] == ["me@example.com", "friend@example.com"]
    assert users[1]["map_count"] == 1 and users[1]["last_edited_at"]
    found = (await auth_client.get("/api/admin/users", params={"q": "FRIEND"})).json()
    assert [u["email"] for u in found] == ["friend@example.com"]


async def test_disabling_an_account_signs_it_out(
    auth_client: AsyncClient, other: AsyncClient, client: AsyncClient
) -> None:
    me = (await auth_client.get("/api/auth/me")).json()
    friend = (await other.get("/api/auth/me")).json()
    res = await auth_client.patch(f"/api/admin/users/{me['id']}", json={"disabled": True})
    assert res.status_code == 409  # not yourself

    res = await auth_client.patch(f"/api/admin/users/{friend['id']}", json={"disabled": True})
    assert res.status_code == 200 and res.json()["disabled_at"]
    assert (await other.get("/api/auth/me")).status_code == 401
    assert (await other.post("/api/auth/refresh")).status_code == 401
    login = await client.post(
        "/api/auth/login", json={"email": "friend@example.com", "password": "correct-horse"}
    )
    assert login.status_code == 403
    assert login.json()["error"]["code"] == "account_disabled"
    # A wrong password still says only that, so disabling doesn't reveal the account.
    wrong = await client.post(
        "/api/auth/login", json={"email": "friend@example.com", "password": "nope-nope"}
    )
    assert wrong.status_code == 401

    res = await auth_client.patch(
        f"/api/admin/users/{friend['id']}", json={"disabled": False, "is_admin": True}
    )
    assert res.json()["disabled_at"] is None and res.json()["is_admin"]
    login = await client.post(
        "/api/auth/login", json={"email": "friend@example.com", "password": "correct-horse"}
    )
    assert login.status_code == 200 and login.json()["is_admin"]
    missing = await auth_client.patch(
        "/api/admin/users/00000000-0000-0000-0000-000000000000", json={"disabled": True}
    )
    assert missing.status_code == 404


async def test_cli_makes_and_unmakes_administrators(
    auth_client: AsyncClient, other: AsyncClient, capsys: pytest.CaptureFixture[str]
) -> None:
    # The CLI runs its own event loop, so call its coroutine directly here.
    from app.cli import _set_admin

    assert await _set_admin("Friend@Example.com", True)
    assert (await other.get("/api/auth/me")).json()["is_admin"] is True
    assert await _set_admin("friend@example.com", False)
    assert (await other.get("/api/auth/me")).json()["is_admin"] is False
    assert not await _set_admin("nobody@example.com", True)
    with pytest.raises(SystemExit):
        cli(["admin"])  # --email is required


async def test_backup_status(
    auth_client: AsyncClient,
    other: AsyncClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(get_settings(), "backup_dir", str(tmp_path))
    assert (await other.get("/api/admin/backups")).status_code == 403
    out = (await auth_client.get("/api/admin/backups")).json()
    assert out["enabled"] and out["overdue"] and out["items"] == []

    auto = tmp_path / "auto"
    auto.mkdir()
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    (auto / f"mindforge-{stamp}.dump").write_bytes(b"x" * 100)
    (auto / f"uploads-{stamp}.tar.gz").write_bytes(b"x" * 50)
    (auto / "mindforge-20200101-000000.dump").write_bytes(b"x")
    (auto / "mindforge-20200102-000000.dump.partial").write_bytes(b"x")
    (auto / "last-error").write_text("disk full\n")
    out = (await auth_client.get("/api/admin/backups")).json()
    assert not out["overdue"] and out["last_error"] == "disk full"
    assert [(b["name"][:14], b["size"]) for b in out["items"]] == [
        (f"mindforge-{stamp[:4]}", 150),
        ("mindforge-2020", 1),
    ]
    monkeypatch.setattr(get_settings(), "backup_every_hours", 0)
    out = (await auth_client.get("/api/admin/backups")).json()
    assert not out["enabled"] and not out["overdue"]
