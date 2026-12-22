from collections.abc import AsyncIterator

import pytest
from fastapi import APIRouter
from httpx import ASGITransport, AsyncClient

from app.main import app

router = APIRouter()


@router.get("/api/_test/boom")
async def boom() -> None:
    raise RuntimeError("secret internal detail")


app.include_router(router)


@pytest.fixture
async def lenient_client() -> AsyncIterator[AsyncClient]:
    # Starlette re-raises after answering, for its own logging; ignore that here.
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


async def test_unexpected_errors_use_the_envelope_without_internals(
    lenient_client: AsyncClient,
) -> None:
    res = await lenient_client.get("/api/_test/boom")
    assert res.status_code == 500
    body = res.json()
    assert body["error"]["code"] == "internal_error"
    assert "secret" not in res.text


async def test_unknown_routes_use_the_envelope(lenient_client: AsyncClient) -> None:
    res = await lenient_client.get("/api/does-not-exist")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "not_found"
