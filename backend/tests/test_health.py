import tomllib
from pathlib import Path

from httpx import AsyncClient

from app import __version__


async def test_health_reports_db_ok(client: AsyncClient) -> None:
    res = await client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "db": True, "version": __version__}


async def test_public_config_hides_ai_without_key(client: AsyncClient) -> None:
    res = await client.get("/api/config")
    assert res.status_code == 200
    assert res.json() == {"aiEnabled": False, "version": __version__}


def test_version_matches_pyproject() -> None:
    pyproject = Path(__file__).resolve().parents[1] / "pyproject.toml"
    project = tomllib.loads(pyproject.read_text())["project"]
    assert project["version"] == __version__


async def test_unknown_route_uses_error_envelope(client: AsyncClient) -> None:
    res = await client.get("/api/nope")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "not_found"
