from httpx import AsyncClient

from app.config import get_settings
from tests.conftest import register


async def test_register_sets_cookies_and_returns_user(client: AsyncClient) -> None:
    user = await register(client, email="New@Example.com")
    assert user["email"] == "new@example.com"
    assert "password_hash" not in user
    assert "mf_access" in client.cookies
    assert "mf_refresh" in client.cookies


async def test_register_duplicate_email_conflicts(client: AsyncClient) -> None:
    await register(client)
    res = await client.post(
        "/api/auth/register",
        json={"email": "ME@example.com", "password": "another-pass", "display_name": "X"},
    )
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "email_taken"


async def test_register_validates_input(client: AsyncClient) -> None:
    res = await client.post(
        "/api/auth/register", json={"email": "bad", "password": "short", "display_name": ""}
    )
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "validation_error"


async def test_login_and_me(client: AsyncClient) -> None:
    await register(client)
    client.cookies.clear()
    assert (await client.get("/api/auth/me")).status_code == 401

    bad = await client.post(
        "/api/auth/login", json={"email": "me@example.com", "password": "wrong-password"}
    )
    assert bad.status_code == 401

    ok = await client.post(
        "/api/auth/login", json={"email": "me@example.com", "password": "correct-horse"}
    )
    assert ok.status_code == 200
    me = await client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "me@example.com"


async def test_refresh_issues_new_access_cookie(client: AsyncClient) -> None:
    await register(client)
    refresh_token = client.cookies.get("mf_refresh")
    client.cookies.clear()
    client.cookies.set("mf_refresh", refresh_token or "")
    res = await client.post("/api/auth/refresh")
    assert res.status_code == 200
    assert "mf_access" in res.cookies


async def test_refresh_rejects_access_token(client: AsyncClient) -> None:
    await register(client)
    access = client.cookies.get("mf_access")
    client.cookies.clear()
    client.cookies.set("mf_refresh", access or "")
    assert (await client.post("/api/auth/refresh")).status_code == 401


async def test_logout_clears_cookies(client: AsyncClient) -> None:
    await register(client)
    res = await client.post("/api/auth/logout")
    assert res.status_code == 204
    assert (await client.get("/api/auth/me")).status_code == 401


async def test_login_is_rate_limited(client: AsyncClient, monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "auth_rate_limit_per_minute", 3)
    body = {"email": "x@example.com", "password": "whatever1"}
    codes = [(await client.post("/api/auth/login", json=body)).status_code for _ in range(4)]
    assert codes == [401, 401, 401, 429]


async def test_login_with_unusual_email_returns_401_not_422(client: AsyncClient) -> None:
    res = await client.post(
        "/api/auth/login", json={"email": "someone@host.local", "password": "whatever1"}
    )
    assert res.status_code == 401
