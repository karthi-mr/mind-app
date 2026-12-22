import asyncio
from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update

from app import cli
from app.db import SessionLocal
from app.main import app
from app.models import Attachment
from app.services import map_ops
from app.services.upload_cleanup import delete_unused_uploads
from app.storage import LocalStorage, get_storage


@pytest.fixture(autouse=True)
def _tmp_storage(tmp_path: Path) -> Iterator[Path]:
    app.dependency_overrides[get_storage] = lambda: LocalStorage(str(tmp_path))
    yield tmp_path
    app.dependency_overrides.pop(get_storage, None)


def _files(root: Path) -> int:
    return sum(1 for p in root.rglob("*") if p.is_file())


async def _upload(client: AsyncClient, map_id: str, name: str) -> str:
    res = await client.post(
        f"/api/maps/{map_id}/attachments", files={"file": (name, b"hello", "text/plain")}
    )
    assert res.status_code == 201, res.text
    return str(res.json()["id"])


async def _age_all_uploads(days: int) -> None:
    async with SessionLocal() as session:
        await session.execute(
            update(Attachment).values(created_at=map_ops.now() - timedelta(days=days))
        )
        await session.commit()


async def _attach_to_root(client: AsyncClient, map_id: str, att_id: str) -> None:
    sheet = (await client.get(f"/api/maps/{map_id}/sheets")).json()[0]
    full = (await client.get(f"/api/sheets/{sheet['id']}")).json()
    content: dict[str, Any] = full["content"]
    root = content["topics"][content["rootTopicId"]]
    root["attachments"] = [att_id]
    res = await client.put(
        f"/api/sheets/{sheet['id']}", json={"content": content, "revision": full["revision"]}
    )
    assert res.status_code == 200, res.text


async def test_deletes_only_old_uploads_nothing_refers_to(
    auth_client: AsyncClient, _tmp_storage: Path
) -> None:
    map_id = str((await auth_client.post("/api/maps", json={"title": "Files"})).json()["id"])
    used = await _upload(auth_client, map_id, "used.txt")
    unused = await _upload(auth_client, map_id, "unused.txt")
    await _attach_to_root(auth_client, map_id, used)
    storage = LocalStorage(str(_tmp_storage))

    # Too new: kept for undo, even though nothing refers to it.
    async with SessionLocal() as session:
        assert await delete_unused_uploads(session, storage) == 0
    assert _files(_tmp_storage) == 2

    await _age_all_uploads(8)
    async with SessionLocal() as session:
        assert await delete_unused_uploads(session, storage) == 1
        left = (await session.scalars(select(Attachment.id))).all()
    assert [str(i) for i in left] == [used]
    assert _files(_tmp_storage) == 1
    assert (await auth_client.get(f"/api/attachments/{unused}")).status_code == 404


async def test_uploads_in_saved_versions_are_kept(
    auth_client: AsyncClient, _tmp_storage: Path
) -> None:
    map_id = str((await auth_client.post("/api/maps", json={"title": "Files"})).json()["id"])
    att = await _upload(auth_client, map_id, "old.txt")
    await _attach_to_root(auth_client, map_id, att)
    res = await auth_client.post(f"/api/maps/{map_id}/versions", json={"label": "With file"})
    assert res.status_code == 201, res.text
    # Remove it from the topic: only the saved version still refers to it.
    sheet = (await auth_client.get(f"/api/maps/{map_id}/sheets")).json()[0]
    full = (await auth_client.get(f"/api/sheets/{sheet['id']}")).json()
    full["content"]["topics"][full["content"]["rootTopicId"]]["attachments"] = []
    await auth_client.put(
        f"/api/sheets/{sheet['id']}",
        json={"content": full["content"], "revision": full["revision"]},
    )
    await _age_all_uploads(30)
    async with SessionLocal() as session:
        assert await delete_unused_uploads(session, LocalStorage(str(_tmp_storage))) == 0


async def test_cli_runs_the_cleanup(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    async def fake(grace_days: int) -> int:
        assert grace_days == 3
        return 2

    monkeypatch.setattr(cli, "_cleanup", fake)
    # The command starts its own event loop, so run it off the test's loop.
    await asyncio.to_thread(cli.main, ["cleanup-uploads", "--grace-days", "3"])
    assert "Deleted 2 unused upload(s)." in capsys.readouterr().out
