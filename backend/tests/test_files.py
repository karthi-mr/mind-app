"""Phase 7: map lifecycle, folders, sheets, versions, templates and search."""

from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import update

from app.db import SessionLocal
from app.main import app
from app.models import Map, MapVersion
from app.schemas.sheet import SheetContent, dump_content
from app.services import map_ops
from app.services.builtin_templates import SKELETON_CATEGORY, builtins
from app.storage import LocalStorage, get_storage
from tests.conftest import register


@pytest.fixture(autouse=True)
def _tmp_storage(tmp_path: Path) -> Iterator[Path]:
    app.dependency_overrides[get_storage] = lambda: LocalStorage(str(tmp_path))
    yield tmp_path
    app.dependency_overrides.pop(get_storage, None)


def _stored_files(root: Path) -> list[Path]:
    return [p for p in root.rglob("*") if p.is_file()]


async def _map(client: AsyncClient, title: str = "Plan", **extra: Any) -> dict[str, Any]:
    res = await client.post("/api/maps", json={"title": title, **extra})
    assert res.status_code == 201, res.text
    return dict(res.json())


async def _sheets(client: AsyncClient, map_id: str) -> list[dict[str, Any]]:
    return list((await client.get(f"/api/maps/{map_id}/sheets")).json())


async def _save_title(client: AsyncClient, sheet_id: str, title: str) -> int:
    sheet = (await client.get(f"/api/sheets/{sheet_id}")).json()
    content = sheet["content"]
    content["topics"][content["rootTopicId"]]["title"] = title
    res = await client.put(
        f"/api/sheets/{sheet_id}", json={"content": content, "revision": sheet["revision"]}
    )
    assert res.status_code == 200, res.text
    return int(res.json()["revision"])


async def _titles(client: AsyncClient, query: str) -> list[str]:
    return [m["title"] for m in (await client.get(f"/api/maps?{query}")).json()]


# --- Maps -----------------------------------------------------------------------------------


async def test_archive_trash_restore_and_delete(auth_client: AsyncClient, tmp_path: Path) -> None:
    m = await _map(auth_client)
    url = f"/api/maps/{m['id']}"

    assert (await auth_client.patch(url, json={"archived": True})).json()["archived_at"]
    assert await _titles(auth_client, "view=active") == []
    assert await _titles(auth_client, "view=archived") == ["Plan"]
    await auth_client.patch(url, json={"archived": False})

    assert (await auth_client.delete(url)).status_code == 409  # must be in the trash first
    assert (await auth_client.post(f"{url}/trash")).json()["deleted_at"]
    assert await _titles(auth_client, "view=trash") == ["Plan"]
    assert (await auth_client.post(f"{url}/restore")).json()["deleted_at"] is None
    assert await _titles(auth_client, "view=active") == ["Plan"]

    upload = await auth_client.post(
        f"{url}/attachments", files={"file": ("a.txt", b"hello", "text/plain")}
    )
    assert upload.status_code == 201
    await auth_client.post(f"{url}/trash")
    assert (await auth_client.delete(url)).status_code == 204
    assert (await auth_client.get(url)).status_code == 404
    assert _stored_files(tmp_path) == []


async def test_empty_trash_deletes_only_trashed_maps_and_their_files(
    auth_client: AsyncClient, tmp_path: Path
) -> None:
    keep = await _map(auth_client, "Keep")
    gone = [await _map(auth_client, "Gone 1"), await _map(auth_client, "Gone 2")]
    for m in [keep, *gone]:
        upload = await auth_client.post(
            f"/api/maps/{m['id']}/attachments", files={"file": ("a.txt", b"hi", "text/plain")}
        )
        assert upload.status_code == 201
    for m in gone:
        await auth_client.post(f"/api/maps/{m['id']}/trash")
    assert len(_stored_files(tmp_path)) == 3

    res = await auth_client.post("/api/maps/trash/empty")
    assert res.status_code == 200 and res.json() == {"deleted": 2}
    assert await _titles(auth_client, "view=trash") == []
    assert await _titles(auth_client, "view=active") == ["Keep"]
    for m in gone:
        assert (await auth_client.get(f"/api/maps/{m['id']}")).status_code == 404
    assert len(_stored_files(tmp_path)) == 1  # only Keep's file is left
    # An empty trash is fine.
    assert (await auth_client.post("/api/maps/trash/empty")).json() == {"deleted": 0}


async def test_empty_trash_leaves_other_users_alone(client: AsyncClient) -> None:
    await register(client, "one@example.com")
    mine = await _map(client, "Mine")
    await client.post(f"/api/maps/{mine['id']}/trash")
    await register(client, "two@example.com")
    assert (await client.post("/api/maps/trash/empty")).json() == {"deleted": 0}
    await client.post("/api/auth/logout")
    client.cookies.clear()
    assert (await client.post("/api/maps/trash/empty")).status_code == 401
    await client.post(
        "/api/auth/login", json={"email": "one@example.com", "password": "correct-horse"}
    )
    assert await _titles(client, "view=trash") == ["Mine"]


async def test_trash_is_emptied_after_30_days(auth_client: AsyncClient) -> None:
    old, fresh = await _map(auth_client, "Old"), await _map(auth_client, "Fresh")
    for m in (old, fresh):
        await auth_client.post(f"/api/maps/{m['id']}/trash")
    async with SessionLocal() as session:
        await session.execute(
            update(Map)
            .where(Map.id == old["id"])
            .values(deleted_at=map_ops.now() - timedelta(days=31))
        )
        await session.commit()
    assert await _titles(auth_client, "view=trash") == ["Fresh"]
    assert (await auth_client.get(f"/api/maps/{old['id']}")).status_code == 404


async def test_duplicate_copies_every_sheet(auth_client: AsyncClient) -> None:
    m = await _map(auth_client)
    await auth_client.post(f"/api/maps/{m['id']}/sheets", json={"title": "Second"})
    res = await auth_client.post(f"/api/maps/{m['id']}/duplicate")
    assert res.status_code == 201
    copy = res.json()
    assert copy["title"] == "Copy of Plan" and copy["id"] != m["id"]
    assert [s["title"] for s in await _sheets(auth_client, copy["id"])] == ["Sheet 1", "Second"]


async def test_search_matches_topic_text(auth_client: AsyncClient) -> None:
    a, _ = await _map(auth_client, "Alpha"), await _map(auth_client, "Beta")
    [sheet] = await _sheets(auth_client, a["id"])
    await _save_title(auth_client, sheet["id"], "Roadmap planning")
    assert await _titles(auth_client, "q=roadm") == ["Alpha"]
    assert await _titles(auth_client, "q=bet") == ["Beta"]
    assert await _titles(auth_client, "q=100%25") == []  # a literal %, not a wildcard

    hits = (await auth_client.get("/api/search?q=plan")).json()
    assert [(h["map_title"], h["sheet_title"], h["text"]) for h in hits] == [
        ("Alpha", "Sheet 1", "Roadmap planning")
    ]
    assert (await auth_client.get("/api/search?q=%21%21")).json() == []


# --- Folders --------------------------------------------------------------------------------


async def test_folders_tree_moves_and_delete(auth_client: AsyncClient) -> None:
    work = (await auth_client.post("/api/folders", json={"name": "Work"})).json()
    sub = (
        await auth_client.post("/api/folders", json={"name": "Q1", "parent_id": work["id"]})
    ).json()
    m = await _map(auth_client, folder_id=sub["id"])
    assert await _titles(auth_client, f"folder_id={sub['id']}") == ["Plan"]
    assert await _titles(auth_client, f"folder_id={work['id']}") == []

    cycle = await auth_client.patch(f"/api/folders/{work['id']}", json={"parent_id": sub["id"]})
    assert cycle.status_code == 422
    renamed = await auth_client.patch(f"/api/folders/{sub['id']}", json={"name": "Quarter 1"})
    assert renamed.json()["name"] == "Quarter 1"

    # Deleting a folder moves what's inside it up a level.
    assert (await auth_client.delete(f"/api/folders/{sub['id']}")).status_code == 204
    assert (await auth_client.get(f"/api/maps/{m['id']}")).json()["folder_id"] == work["id"]
    moved = await auth_client.patch(f"/api/maps/{m['id']}", json={"folder_id": None})
    assert moved.json()["folder_id"] is None
    names = [f["name"] for f in (await auth_client.get("/api/folders")).json()]
    assert names == ["Work"]


async def test_folders_are_owner_only(client: AsyncClient) -> None:
    await register(client, "a@example.com")
    folder = (await client.post("/api/folders", json={"name": "Mine"})).json()
    await register(client, "b@example.com")
    assert (await client.get("/api/folders")).json() == []
    assert (await client.delete(f"/api/folders/{folder['id']}")).status_code == 404
    res = await client.post("/api/maps", json={"title": "X", "folder_id": folder["id"]})
    assert res.status_code == 404


# --- Sheets ---------------------------------------------------------------------------------


async def test_sheet_create_rename_reorder_duplicate_delete(auth_client: AsyncClient) -> None:
    m = await _map(auth_client)
    [first] = await _sheets(auth_client, m["id"])
    second = (await auth_client.post(f"/api/maps/{m['id']}/sheets", json={})).json()
    assert second["title"] == "Sheet 2" and second["position"] == 1

    await auth_client.patch(f"/api/sheets/{first['id']}", json={"title": "Overview"})
    copy = (await auth_client.post(f"/api/sheets/{first['id']}/duplicate")).json()
    titles = [s["title"] for s in await _sheets(auth_client, m["id"])]
    assert titles == ["Overview", "Overview (copy)", "Sheet 2"]

    ids = [second["id"], first["id"], copy["id"]]
    res = await auth_client.put(f"/api/maps/{m['id']}/sheets/order", json={"ids": ids})
    assert [s["id"] for s in res.json()] == ids
    bad = await auth_client.put(f"/api/maps/{m['id']}/sheets/order", json={"ids": ids[:2]})
    assert bad.status_code == 422

    for sheet_id in ids[:2]:
        assert (await auth_client.delete(f"/api/sheets/{sheet_id}")).status_code == 204
    remaining = await _sheets(auth_client, m["id"])
    assert [(s["title"], s["position"]) for s in remaining] == [("Overview (copy)", 0)]
    assert (await auth_client.delete(f"/api/sheets/{copy['id']}")).status_code == 409
    versions = (await auth_client.get(f"/api/maps/{m['id']}/versions")).json()
    assert [v["label"] for v in versions][-1] == "Before deleting “Sheet 2”"


async def test_sheet_changes_keep_the_revision(auth_client: AsyncClient) -> None:
    m = await _map(auth_client)
    [sheet] = await _sheets(auth_client, m["id"])
    await auth_client.post(f"/api/maps/{m['id']}/sheets", json={})
    await auth_client.patch(f"/api/sheets/{sheet['id']}", json={"title": "Renamed"})
    assert (await auth_client.get(f"/api/maps/{m['id']}")).json()["revision"] == 1
    assert await _save_title(auth_client, sheet["id"], "Still saves") == 2


# --- Versions -------------------------------------------------------------------------------


async def test_auto_versions_at_most_every_ten_minutes(auth_client: AsyncClient) -> None:
    m = await _map(auth_client)
    [sheet] = await _sheets(auth_client, m["id"])
    await _save_title(auth_client, sheet["id"], "One")
    await _save_title(auth_client, sheet["id"], "Two")
    versions = (await auth_client.get(f"/api/maps/{m['id']}/versions")).json()
    assert [v["is_auto"] for v in versions] == [True]

    async with SessionLocal() as session:
        await session.execute(
            update(MapVersion).values(created_at=map_ops.now() - timedelta(minutes=11))
        )
        await session.commit()
    await _save_title(auth_client, sheet["id"], "Three")
    assert len((await auth_client.get(f"/api/maps/{m['id']}/versions")).json()) == 2


async def test_manual_version_preview_and_restore(auth_client: AsyncClient) -> None:
    m = await _map(auth_client)
    [sheet] = await _sheets(auth_client, m["id"])
    await _save_title(auth_client, sheet["id"], "Original")
    res = await auth_client.post(f"/api/maps/{m['id']}/versions", json={"label": " Draft 1 "})
    assert res.status_code == 201 and res.json()["label"] == "Draft 1"
    version_id = res.json()["id"]

    await _save_title(auth_client, sheet["id"], "Changed")
    added = (await auth_client.post(f"/api/maps/{m['id']}/sheets", json={"title": "Extra"})).json()

    preview = (await auth_client.get(f"/api/versions/{version_id}")).json()
    [snap] = preview["sheets"]
    assert snap["content"]["topics"]["t_root"]["title"] == "Original"

    before = (await auth_client.get(f"/api/maps/{m['id']}")).json()["revision"]
    restored = await auth_client.post(f"/api/versions/{version_id}/restore")
    assert restored.status_code == 200
    assert restored.json()["revision"] == before + 1

    sheets = await _sheets(auth_client, m["id"])
    assert [s["id"] for s in sheets] == [sheet["id"]]  # the sheet added later is gone
    assert added["id"] not in {s["id"] for s in sheets}
    content = (await auth_client.get(f"/api/sheets/{sheet['id']}")).json()["content"]
    assert content["topics"]["t_root"]["title"] == "Original"
    labels = [v["label"] for v in (await auth_client.get(f"/api/maps/{m['id']}/versions")).json()]
    assert "Before restore" in labels


async def test_versions_are_owner_only(client: AsyncClient) -> None:
    await register(client, "a@example.com")
    m = await _map(client)
    v = (await client.post(f"/api/maps/{m['id']}/versions", json={})).json()
    await register(client, "b@example.com")
    assert (await client.get(f"/api/maps/{m['id']}/versions")).status_code == 404
    assert (await client.get(f"/api/versions/{v['id']}")).status_code == 404
    assert (await client.post(f"/api/versions/{v['id']}/restore")).status_code == 404


# --- Templates ------------------------------------------------------------------------------


def test_builtin_templates_are_valid_and_plentiful() -> None:
    all_builtins = builtins()
    templates = [b for b in all_builtins if b.category != SKELETON_CATEGORY]
    skeletons = [b for b in all_builtins if b.category == SKELETON_CATEGORY]
    assert len(templates) >= 12
    assert {s.content["sheets"][0]["content"]["structure"]["type"] for s in skeletons} == {
        "mindmap", "logic", "org", "tree", "brace", "timeline", "fishbone", "matrix", "treeTable",
    }  # fmt: skip
    assert len({b.id for b in all_builtins}) == len(all_builtins)
    for b in all_builtins:
        for sheet in b.content["sheets"]:
            # Already in saved-sheet form, defaults included (the gallery draws it as is).
            content = sheet["content"]
            assert dump_content(SheetContent.model_validate(content)) == content


async def test_template_gallery_and_create_from_template(auth_client: AsyncClient) -> None:
    gallery = (await auth_client.get("/api/templates")).json()
    swot = next(t for t in gallery if t["name"] == "SWOT analysis")
    assert swot["is_builtin"] and not swot["is_skeleton"]
    assert swot["preview"]["structure"]["type"] == "matrix"
    assert any(t["is_skeleton"] for t in gallery)

    m = await _map(auth_client, "My SWOT", template_id=swot["id"])
    [sheet] = await _sheets(auth_client, m["id"])
    content = (await auth_client.get(f"/api/sheets/{sheet['id']}")).json()["content"]
    assert content["topics"]["t_root"]["title"] == "SWOT analysis"
    assert len(content["topics"]) > 5


async def test_save_map_as_template_and_delete(auth_client: AsyncClient) -> None:
    m = await _map(auth_client)
    await auth_client.post(f"/api/maps/{m['id']}/sheets", json={"title": "Two"})
    res = await auth_client.post(
        "/api/templates", json={"map_id": m["id"], "name": "Mine", "category": "Work"}
    )
    assert res.status_code == 201
    mine = res.json()
    assert not mine["is_builtin"] and [s["title"] for s in mine["sheets"]] == ["Sheet 1", "Two"]

    from_mine = await _map(auth_client, "From mine", template_id=mine["id"])
    assert len(await _sheets(auth_client, from_mine["id"])) == 2

    builtin_id = builtins()[0].id
    assert (await auth_client.delete(f"/api/templates/{builtin_id}")).status_code == 403
    assert (await auth_client.delete(f"/api/templates/{mine['id']}")).status_code == 204
    assert (await auth_client.get(f"/api/templates/{mine['id']}")).status_code == 404


async def test_templates_are_owner_only(client: AsyncClient) -> None:
    await register(client, "a@example.com")
    m = await _map(client)
    mine = (await client.post("/api/templates", json={"map_id": m["id"], "name": "A"})).json()
    await register(client, "b@example.com")
    assert all(t["is_builtin"] for t in (await client.get("/api/templates")).json())
    assert (await client.get(f"/api/templates/{mine['id']}")).status_code == 404
    res = await client.post("/api/maps", json={"title": "X", "template_id": mine["id"]})
    assert res.status_code == 404
    res = await client.post("/api/templates", json={"map_id": m["id"], "name": "Steal"})
    assert res.status_code == 404
