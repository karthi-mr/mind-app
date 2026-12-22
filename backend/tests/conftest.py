"""Tests run against a separate database (TEST_DATABASE_URL), recreated once per session."""

import os

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+asyncpg://mindforge:mindforge@db:5432/mindforge_test"
)
os.environ.setdefault("JWT_SECRET", "test-secret-test-secret-test-secret")
os.environ["AUTH_RATE_LIMIT_PER_MINUTE"] = "1000"

from collections.abc import AsyncIterator  # noqa: E402

import pytest  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import make_url, text  # noqa: E402
from sqlalchemy.ext.asyncio import create_async_engine  # noqa: E402
from sqlalchemy.pool import NullPool  # noqa: E402

from app import models  # noqa: E402, F401
from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.services.rate_limit import auth_limiter  # noqa: E402
from app.services.two_step import wrong_codes  # noqa: E402


async def _ensure_test_database() -> None:
    """Create the test database on first run (the dev/prod volume only has the main one)."""
    url = make_url(os.environ["DATABASE_URL"])
    admin = create_async_engine(
        url.set(database="postgres"), isolation_level="AUTOCOMMIT", poolclass=NullPool
    )
    async with admin.connect() as conn:
        exists = await conn.scalar(
            text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": url.database}
        )
        if not exists:
            await conn.execute(text(f'CREATE DATABASE "{url.database}"'))
    await admin.dispose()


@pytest.fixture(scope="session", autouse=True)
async def _schema() -> AsyncIterator[None]:
    await _ensure_test_database()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()


@pytest.fixture(autouse=True)
async def _clean_db() -> AsyncIterator[None]:
    yield
    async with engine.begin() as conn:
        names = ", ".join(t.name for t in reversed(Base.metadata.sorted_tables))
        await conn.execute(text(f"TRUNCATE {names} CASCADE"))
    auth_limiter.reset()
    wrong_codes.reset()


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


async def register(
    client: AsyncClient, email: str = "me@example.com", password: str = "correct-horse"
) -> dict[str, str]:
    res = await client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "display_name": "Me"},
    )
    assert res.status_code == 201, res.text
    return dict(res.json())


@pytest.fixture
async def auth_client(client: AsyncClient) -> AsyncClient:
    await register(client)
    return client
