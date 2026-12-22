"""Two-step sign-in: setup, signing in with codes, recovery codes, limits, turning it off."""

import base64

from httpx import ASGITransport, AsyncClient, Response

from app.cli import _reset_two_step
from app.main import app
from app.services import two_step
from tests.conftest import register

PASSWORD = "correct-horse"


def _code(secret: str, offset: int = 0) -> str:
    return two_step.code_at(secret, two_step.current_step() + offset)


async def _turn_on(client: AsyncClient) -> tuple[str, list[str]]:
    res = await client.post("/api/auth/two-step/setup", json={"password": PASSWORD})
    assert res.status_code == 200, res.text
    secret = res.json()["secret"]
    assert res.json()["qr"].startswith("data:image/svg+xml")
    # The previous step's code, so the current one is still unused.
    res = await client.post("/api/auth/two-step/enable", json={"code": _code(secret, -1)})
    assert res.status_code == 200, res.text
    return secret, res.json()["recovery_codes"]


async def _login(client: AsyncClient, code: str | None = None, pw: str = PASSWORD) -> Response:
    return await client.post(
        "/api/auth/login", json={"email": "me@example.com", "password": pw, "code": code}
    )


def test_codes_match_the_standard() -> None:
    # RFC 6238 appendix B (SHA-1), last six digits.
    secret = base64.b32encode(b"12345678901234567890").decode()
    for now, expected in ((59, "287082"), (1111111109, "081804"), (20000000000, "353130")):
        assert two_step.code_at(secret, two_step.current_step(now)) == expected
        assert two_step.matching_step(secret, expected, now=now) == now // 30
    assert two_step.matching_step(secret, "287082", now=59 + 90) is None  # too old


async def test_sign_in_needs_a_code(auth_client: AsyncClient) -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as phone:
        assert (await _login(phone)).status_code == 200
        secret, recovery = await _turn_on(auth_client)
        # Turning it on signs other sessions out, and this one stays in.
        assert (await phone.get("/api/auth/me")).status_code == 401
        assert (await auth_client.get("/api/auth/me")).json()["two_step"] is True
        assert len(set(recovery)) == 10

        res = await _login(phone)
        assert res.status_code == 401 and res.json()["error"]["code"] == "code_required"
        # A wrong password never reveals that a code is needed.
        res = await _login(phone, pw="nope")
        assert res.json()["error"]["code"] == "invalid_credentials"
        assert (await phone.get("/api/auth/me")).status_code == 401

        code = _code(secret)
        spaced = f"{code[:3]} {code[3:]}"
        assert (await _login(phone, spaced)).status_code == 200
        res = await _login(phone, code)
        assert res.status_code == 403 and res.json()["error"]["code"] == "wrong_code"  # reused

        assert (await _login(phone, recovery[0].upper())).status_code == 200
        assert (await _login(phone, recovery[0])).status_code == 403
        status = (await phone.get("/api/auth/two-step")).json()
        assert status["enabled_at"] and status["recovery_codes_left"] == 9


async def test_guessing_is_limited(auth_client: AsyncClient) -> None:
    secret, recovery = await _turn_on(auth_client)
    for _ in range(two_step.WRONG_CODES_ALLOWED):
        assert (await _login(auth_client, "not-a-code")).status_code == 403
    assert (await _login(auth_client, _code(secret))).status_code == 429
    assert (await _login(auth_client, recovery[0])).status_code == 429


async def test_setup_needs_the_password_and_a_right_code(auth_client: AsyncClient) -> None:
    assert (await auth_client.get("/api/auth/two-step")).json()["enabled_at"] is None
    res = await auth_client.post("/api/auth/two-step/enable", json={"code": "123456"})
    assert res.status_code == 409  # setup not started
    res = await auth_client.post("/api/auth/two-step/setup", json={"password": "nope"})
    assert res.status_code == 403
    await auth_client.post("/api/auth/two-step/setup", json={"password": PASSWORD})
    res = await auth_client.post("/api/auth/two-step/enable", json={"code": "nope"})
    assert res.status_code == 403
    # An unfinished setup changes nothing about signing in.
    assert (await _login(auth_client)).status_code == 200


async def test_new_recovery_codes_and_turning_it_off(auth_client: AsyncClient) -> None:
    _, old = await _turn_on(auth_client)
    res = await auth_client.post("/api/auth/two-step/setup", json={"password": PASSWORD})
    assert res.status_code == 409  # can't be replaced while it's on
    res = await auth_client.post(
        "/api/auth/two-step/recovery-codes", json={"password": PASSWORD, "code": old[0]}
    )
    new = res.json()["recovery_codes"]
    assert (await _login(auth_client, old[1])).status_code == 403

    bad = {"password": "nope", "code": new[0]}
    assert (await auth_client.post("/api/auth/two-step/disable", json=bad)).status_code == 403
    bad = {"password": PASSWORD, "code": "nope"}
    assert (await auth_client.post("/api/auth/two-step/disable", json=bad)).status_code == 403
    good = {"password": PASSWORD, "code": new[0]}
    assert (await auth_client.post("/api/auth/two-step/disable", json=good)).status_code == 204
    assert (await _login(auth_client)).status_code == 200


async def test_operator_can_reset_it(client: AsyncClient) -> None:
    await register(client)
    await _turn_on(client)
    assert await _reset_two_step("ME@example.com")
    assert not await _reset_two_step("nobody@example.com")
    assert (await _login(client)).status_code == 200


async def test_needs_a_session(client: AsyncClient) -> None:
    assert (await client.get("/api/auth/two-step")).status_code == 401
    for path in ("setup", "enable", "disable", "recovery-codes"):
        body = {"password": "x", "code": "x"}
        assert (await client.post(f"/api/auth/two-step/{path}", json=body)).status_code == 401
