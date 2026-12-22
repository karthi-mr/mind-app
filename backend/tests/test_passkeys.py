"""Passkeys, checked with a small software authenticator."""

import hashlib
import json
import struct
from typing import Any

import cbor2
import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import AsyncClient
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url

from app.services.passkeys import challenges

ORIGIN = "http://test"
START = "/api/auth/passkeys/add/start"


class Device:
    """Holds one passkey and answers the browser's requests like a real authenticator."""

    def __init__(self) -> None:
        self.key = ec.generate_private_key(ec.SECP256R1())
        self.id = b"device-credential"
        self.count = 0

    def _auth_data(self, rp_id: str, flags: int, extra: bytes = b"") -> bytes:
        self.count += 1
        return (
            hashlib.sha256(rp_id.encode()).digest()
            + bytes([flags])
            + struct.pack(">I", self.count)
            + extra
        )

    @staticmethod
    def _client_data(kind: str, options: dict[str, Any], origin: str) -> bytes:
        return json.dumps(
            {"type": kind, "challenge": options["challenge"], "origin": origin}
        ).encode()

    def create(self, options: dict[str, Any], verified: bool = True) -> dict[str, Any]:
        point = self.key.public_key().public_numbers()
        cose = cbor2.dumps(
            {1: 2, 3: -7, -1: 1, -2: point.x.to_bytes(32, "big"), -3: point.y.to_bytes(32, "big")}
        )
        attested = bytes(16) + struct.pack(">H", len(self.id)) + self.id + cose
        flags = 0x41 | (0x04 if verified else 0)
        data = self._auth_data(options["rp"]["id"], flags, attested)
        client = self._client_data("webauthn.create", options, ORIGIN)
        return {
            "id": bytes_to_base64url(self.id),
            "rawId": bytes_to_base64url(self.id),
            "type": "public-key",
            "response": {
                "clientDataJSON": bytes_to_base64url(client),
                "attestationObject": bytes_to_base64url(
                    cbor2.dumps({"fmt": "none", "attStmt": {}, "authData": data})
                ),
            },
        }

    def get(
        self, options: dict[str, Any], *, verified: bool = True, origin: str = ORIGIN
    ) -> dict[str, Any]:
        data = self._auth_data(options["rpId"], 0x01 | (0x04 if verified else 0))
        client = self._client_data("webauthn.get", options, origin)
        signature = self.key.sign(data + hashlib.sha256(client).digest(), ec.ECDSA(hashes.SHA256()))
        return {
            "id": bytes_to_base64url(self.id),
            "rawId": bytes_to_base64url(self.id),
            "type": "public-key",
            "response": {
                "clientDataJSON": bytes_to_base64url(client),
                "authenticatorData": bytes_to_base64url(data),
                "signature": bytes_to_base64url(signature),
            },
        }


@pytest.fixture(autouse=True)
def _no_challenges() -> None:
    challenges.reset()


async def _add(client: AsyncClient, device: Device, name: str = "Laptop") -> dict[str, Any]:
    start = (await client.post(START, json={"password": "correct-horse"})).json()
    res = await client.post(
        "/api/auth/passkeys/add/finish",
        json={"key": start["key"], "credential": device.create(start["options"]), "name": name},
    )
    assert res.status_code == 201, res.text
    return dict(res.json())


async def _login(client: AsyncClient, device: Device, **how: Any) -> Any:
    start = (await client.post("/api/auth/passkeys/login/start")).json()
    return await client.post(
        "/api/auth/passkeys/login/finish",
        json={"key": start["key"], "credential": device.get(start["options"], **how)},
    )


async def test_add_list_sign_in_and_remove(auth_client: AsyncClient) -> None:
    device = Device()
    assert (await auth_client.post(START, json={"password": "nope"})).status_code == 403
    start = (await auth_client.post(START, json={"password": "correct-horse"})).json()
    assert start["options"]["rp"]["id"] == "test"
    assert start["options"]["authenticatorSelection"]["userVerification"] == "required"
    added = await _add(auth_client, device)
    listed = (await auth_client.get("/api/auth/passkeys")).json()
    assert [p["name"] for p in listed] == ["Laptop"] and listed[0]["last_used_at"] is None

    auth_client.cookies.clear()
    res = await _login(auth_client, device)
    assert res.status_code == 200 and res.json()["email"] == "me@example.com"
    assert (await auth_client.get("/api/auth/me")).status_code == 200
    assert (await auth_client.get("/api/auth/passkeys")).json()[0]["last_used_at"]

    gone = await auth_client.delete(f"/api/auth/passkeys/{added['id']}")
    assert gone.status_code == 204
    auth_client.cookies.clear()
    assert (await _login(auth_client, device)).status_code == 401


async def test_an_answer_works_once(auth_client: AsyncClient) -> None:
    device = Device()
    await _add(auth_client, device)
    start = (await auth_client.post("/api/auth/passkeys/login/start")).json()
    body = {"key": start["key"], "credential": device.get(start["options"])}
    assert (await auth_client.post("/api/auth/passkeys/login/finish", json=body)).status_code == 200
    again = await auth_client.post("/api/auth/passkeys/login/finish", json=body)
    assert again.status_code == 400 and again.json()["error"]["code"] == "expired"


async def test_wrong_answers_are_refused(auth_client: AsyncClient) -> None:
    device = Device()
    await _add(auth_client, device)
    auth_client.cookies.clear()
    # Another site's origin, no screen lock, someone else's key, and a changed signature.
    assert (await _login(auth_client, device, origin="https://evil.example")).status_code == 401
    assert (await _login(auth_client, device, verified=False)).status_code == 401
    assert (await _login(auth_client, Device())).status_code == 401
    start = (await auth_client.post("/api/auth/passkeys/login/start")).json()
    answer = device.get(start["options"])
    signature = bytearray(base64url_to_bytes(answer["response"]["signature"]))
    signature[-1] ^= 1
    answer["response"]["signature"] = bytes_to_base64url(bytes(signature))
    res = await auth_client.post(
        "/api/auth/passkeys/login/finish", json={"key": start["key"], "credential": answer}
    )
    assert res.status_code == 401
    res = await auth_client.post(
        "/api/auth/passkeys/login/finish", json={"key": "x", "credential": {}}
    )
    assert res.status_code == 400
    assert (await auth_client.get("/api/auth/me")).status_code == 401


async def test_adding_needs_the_screen_lock_and_a_new_key(auth_client: AsyncClient) -> None:
    device = Device()
    start = (await auth_client.post(START, json={"password": "correct-horse"})).json()
    res = await auth_client.post(
        "/api/auth/passkeys/add/finish",
        json={
            "key": start["key"],
            "credential": device.create(start["options"], verified=False),
        },
    )
    assert res.status_code == 400
    await _add(auth_client, device)
    start = (await auth_client.post(START, json={"password": "correct-horse"})).json()
    assert len(start["options"]["excludeCredentials"]) == 1
    res = await auth_client.post(
        "/api/auth/passkeys/add/finish",
        json={"key": start["key"], "credential": device.create(start["options"])},
    )
    assert res.status_code == 409


async def test_a_disabled_account_and_other_peoples_passkeys(
    auth_client: AsyncClient, client: AsyncClient
) -> None:
    from sqlalchemy import text

    from app.db import engine
    from tests.conftest import register

    device = Device()
    added = await _add(auth_client, device)
    async with engine.begin() as conn:
        await conn.execute(text("update users set disabled_at = now()"))
    auth_client.cookies.clear()
    res = await _login(auth_client, device)
    assert res.status_code == 403 and res.json()["error"]["code"] == "account_disabled"
    await register(client, "other@example.com")
    assert (await client.get("/api/auth/passkeys")).json() == []
    assert (await client.delete(f"/api/auth/passkeys/{added['id']}")).status_code == 404
