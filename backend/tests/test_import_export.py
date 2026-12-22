"""Phase 8: importers (with sample files), text exporters, and the import/export API."""

import io
import json
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient

from app.exporters.outline import to_json, to_markdown, to_opml, to_text
from app.importers.common import UnreadableFileError
from app.importers.freemind import parse_freemind
from app.importers.markdown import parse_markdown
from app.importers.native import parse_native
from app.importers.opml import parse_opml
from app.importers.text import parse_text
from app.importers.xmind import map_marker, map_structure, parse_xmind
from app.main import app
from app.schemas.sheet import SheetContent
from app.storage import LocalStorage, get_storage
from tests.conftest import register

SAMPLES = Path(__file__).parent / "samples"


def _sample(name: str) -> bytes:
    return (SAMPLES / name).read_bytes()


def _stored_files(root: Path) -> list[Path]:
    return [p for p in root.rglob("*") if p.is_file()]


@pytest.fixture(autouse=True)
def _tmp_storage(tmp_path: Path) -> Iterator[Path]:
    app.dependency_overrides[get_storage] = lambda: LocalStorage(str(tmp_path))
    yield tmp_path
    app.dependency_overrides.pop(get_storage, None)


def _titles(content: dict[str, Any], topic_id: str | None = None) -> Any:
    """The tree as nested (title, [children]) for easy comparison."""
    topic = content["topics"][topic_id or content["rootTopicId"]]
    kids = [_titles(content, c) for c in topic["children"]]
    return (topic["title"], kids) if kids else topic["title"]


def _by_title(content: dict[str, Any], title: str) -> dict[str, Any]:
    return next(t for t in content["topics"].values() if t["title"] == title)


def _xmind(content: Any, extra: dict[str, bytes] | None = None) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        if content is not None:
            z.writestr("content.json", json.dumps(content))
        for name, data in (extra or {}).items():
            z.writestr(name, data)
    return buf.getvalue()


# ---- Markdown ---------------------------------------------------------------------------


def test_markdown_headings_lists_notes_tasks_and_links() -> None:
    result = parse_markdown((SAMPLES / "trip.md").read_text(), "trip.md")
    assert result.title == "Trip planning"
    content = result.sheets[0]["content"]
    assert _titles(content) == (
        "Trip planning",
        [
            ("Travel", [("Book flights", ["Compare prices", "Pick seats"]), "Train times"]),
            ("Stay", ["Hotel", "Backup: camping"]),
        ],
    )
    root = content["topics"]["t_root"]
    assert root["notes"]["text"] == "Notes about the whole trip."
    assert _by_title(content, "Compare prices")["task"]["done"] is True
    assert _by_title(content, "Pick seats")["task"]["done"] is False
    assert _by_title(content, "Train times")["hyperlink"] == {
        "kind": "url",
        "target": "https://example.com/trains",
    }
    assert "Bring the tent." in _by_title(content, "Backup: camping")["notes"]["text"]
    # Code blocks are notes, not topics; the image is reported.
    assert not any(t["title"] == "not a heading" for t in content["topics"].values())
    assert result.skipped == ["1 images (only their descriptions were kept)"]


def test_markdown_several_top_headings_make_sheets() -> None:
    result = parse_markdown((SAMPLES / "sheets.md").read_text(), "sheets.md")
    assert [s["title"] for s in result.sheets] == ["First sheet", "Second sheet"]
    assert _titles(result.sheets[1]["content"]) == ("Second sheet", ["Three"])


def test_markdown_list_only_and_empty() -> None:
    result = parse_markdown("- a\n- b\n", "ideas.md")
    assert _titles(result.sheets[0]["content"]) == ("ideas", ["a", "b"])
    with pytest.raises(UnreadableFileError):
        parse_markdown("just a paragraph\n", "x.md")


# ---- OPML and text ----------------------------------------------------------------------


def test_opml_outline_notes_and_safe_links() -> None:
    result = parse_opml(_sample("reading.opml"), "reading.opml")
    content = result.sheets[0]["content"]
    assert result.title == "Reading list"
    assert _titles(content) == (
        "Reading list",
        [("Fiction", ["A novel", "Short stories"]), "Non-fiction"],
    )
    assert content["topics"]["t_root"]["notes"]["text"] == "Books for this year"
    assert _by_title(content, "A novel")["hyperlink"]["target"] == "https://example.com/novel"
    assert _by_title(content, "Short stories")["hyperlink"] is None  # javascript: dropped


def test_freemind_nodes_notes_icons_and_links() -> None:
    result = parse_freemind(_sample("garden-plan.mm"), "garden-plan.mm")
    content = result.sheets[0]["content"]
    assert result.title == "Garden plan"
    assert _titles(content) == (
        "Garden plan",
        [("Beds", ["Tomatoes", "Herbs & flowers"]), ("Watering", ["Hose"])],
    )
    root = content["topics"]["t_root"]
    assert root["notes"]["text"] == "Spring 2027\nStart early"
    beds = _by_title(content, "Beds")
    assert beds["collapsed"] is True
    assert beds["markers"] == ["priority-1", "symbol-check"]
    assert beds["notes"]["text"] == "Size: 3 m"
    assert _by_title(content, "Herbs & flowers")["notes"]["text"] == "Basil, mint"
    assert _by_title(content, "Watering")["markers"] == ["progress-50"]
    assert _by_title(content, "Tomatoes")["hyperlink"] == {
        "kind": "url",
        "target": "https://example.com/tomatoes",
    }
    tomatoes_id = _by_title(content, "Tomatoes")["id"]
    assert _by_title(content, "Watering")["hyperlink"] == {"kind": "topic", "target": tomatoes_id}
    assert _by_title(content, "Hose")["hyperlink"] is None
    [rel] = content["relationships"]
    assert (rel["from"], rel["to"], rel["label"]) == (
        beds["id"],
        _by_title(content, "Watering")["id"],
        "needs",
    )
    assert any("1 icons with no matching marker (pencil)" in p for p in result.skipped)
    assert any("links to files" in p for p in result.skipped)


def test_freemind_rejects_other_xml() -> None:
    with pytest.raises(UnreadableFileError):
        parse_freemind(b"<map>", "x.mm")
    with pytest.raises(UnreadableFileError):
        parse_freemind(b"<opml><body/></opml>", "x.mm")


def test_opml_rejects_bad_xml_and_entity_bombs() -> None:
    with pytest.raises(UnreadableFileError):
        parse_opml(b"<opml><body>", "x.opml")
    bomb = (
        b'<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol">'
        b'<!ENTITY lol2 "&lol;&lol;&lol;&lol;">]><opml><body>'
        b'<outline text="&lol2;"/></body></opml>'
    )
    with pytest.raises(UnreadableFileError):
        parse_opml(bomb, "bomb.opml")
    with pytest.raises(UnreadableFileError):
        parse_opml(b"<html><body/></html>", "x.opml")


def test_plain_text_indentation() -> None:
    result = parse_text((SAMPLES / "garden.txt").read_text(), "garden.txt")
    assert _titles(result.sheets[0]["content"]) == (
        "Garden",
        [("Vegetables", ["Tomatoes", "Beans"]), ("Flowers", ["Roses"])],
    )
    with pytest.raises(UnreadableFileError):
        parse_text("  \n\n", "empty.txt")


def test_very_deep_outline_is_flattened_not_crashing() -> None:
    text = "\n".join(" " * i + f"level {i}" for i in range(400))
    result = parse_text(text, "deep.txt")
    SheetContent.model_validate(result.sheets[0]["content"])
    assert any("moved up" in s for s in result.skipped)


# ---- .xmind -----------------------------------------------------------------------------


def test_xmind_sample_maps_everything_it_can() -> None:
    result = parse_xmind(_sample("launch.xmind"), "launch.xmind")
    assert result.title == "Product launch"
    assert [s["title"] for s in result.sheets] == ["Launch", "Risks"]
    content = result.sheets[0]["content"]
    assert content["structure"] == {"type": "logic", "variant": "right"}
    assert _titles(content) == (
        "Product launch",
        [("Marketing", ["Blog post", "Video"]), ("Engineering", ["Beta"])],
    )
    root = content["topics"]["t_root"]
    assert root["notes"]["text"] == "Ship it in spring"
    marketing = _by_title(content, "Marketing")
    assert marketing["labels"] == ["team", "q2"]
    assert marketing["markers"] == ["priority-1", "flag-red"]
    engineering = _by_title(content, "Engineering")
    assert engineering["collapsed"] is True
    assert engineering["markers"] == ["progress-50"]
    assert engineering["structureOverride"] == {"type": "org", "variant": "down"}
    assert engineering["hyperlink"] == {"kind": "topic", "target": marketing["id"]}
    assert _by_title(content, "Blog post")["hyperlink"]["target"] == "https://example.com/blog"

    [floating] = content["floatingTopicIds"]
    assert content["topics"][floating]["title"] == "Loose idea"
    assert content["topics"][floating]["position"] == {"x": 300.0, "y": -120.0}
    [boundary] = content["boundaries"]
    assert (boundary["parentId"], boundary["range"], boundary["title"]) == (
        marketing["id"], [0, 1], "Content",
    )  # fmt: skip
    [summary] = content["summaries"]
    assert content["topics"][summary["topicId"]]["title"] == "Content plan"
    [callout] = content["callouts"]
    assert callout["topicId"] == "t_root"
    assert content["topics"][callout["calloutTopicId"]]["title"] == "Big deal!"
    [rel] = content["relationships"]  # the one to a missing topic is dropped
    assert (rel["from"], rel["to"], rel["label"]) == (
        marketing["id"],
        engineering["id"],
        "depends on",
    )

    risks = result.sheets[1]["content"]
    assert risks["structure"] == {"type": "fishbone", "variant": "left"}
    assert result.skipped == [
        "1 links, boundaries or summaries pointing at missing topics",
        "1 images",
        "1 markers with no equivalent here",
        "Topic styles and themes (our default theme is used)",
    ]
    for sheet in result.sheets:
        SheetContent.model_validate(sheet["content"])


def test_xmind_marker_and_structure_mapping() -> None:
    assert map_marker("priority-9") == "priority-9"
    assert map_marker("task-quarter") == "progress-25"
    assert map_marker("people-dark-gray") == "person-gray"
    assert map_marker("smiley-cry") == "smiley-sad"
    assert map_marker("symbol-wrong") == "symbol-cross"
    assert map_marker("arrow-up-right") == "arrow-up-right"
    assert map_marker("priority-10") is None
    assert map_marker("month-jan") is None
    assert map_structure("org.xmind.ui.map.clockwise") == ("mindmap", "clockwise")
    assert map_structure("org.xmind.ui.tree.left") == ("tree", "left")
    assert map_structure("org.xmind.ui.timeline.vertical") == ("timeline", "vertical")
    assert map_structure("org.xmind.ui.spreadsheet") == ("matrix", None)
    assert map_structure("org.xmind.ui.treetable") == ("treeTable", None)
    assert map_structure("org.xmind.ui.fishbone.rightHeaded") == ("fishbone", "right")
    assert map_structure("something.else") is None


def test_xmind_bad_files_give_clear_errors() -> None:
    with pytest.raises(UnreadableFileError, match="zip"):
        parse_xmind(b"not a zip", "x.xmind")
    with pytest.raises(UnreadableFileError, match="older format"):
        parse_xmind(_xmind(None, {"content.xml": b"<xmap-content/>"}), "old.xmind")
    with pytest.raises(UnreadableFileError, match="No content.json"):
        parse_xmind(_xmind(None, {"other.txt": b"x"}), "x.xmind")
    with pytest.raises(UnreadableFileError, match="can't be read"):
        parse_xmind(_xmind(None, {"content.json": b"{nope"}), "x.xmind")
    with pytest.raises(UnreadableFileError, match="No sheets"):
        parse_xmind(_xmind([{"title": "no root"}]), "x.xmind")


def test_xmind_ignores_junk_values() -> None:
    content = [
        {
            "title": "Junk",
            "rootTopic": {
                "id": "root",
                "title": None,
                "labels": "not a list",
                "markers": [None, {"markerId": 5}],
                "href": "javascript:alert(1)",
                "children": {"attached": ["string", {"id": "k", "title": "Kept"}]},
                "boundaries": [{"range": "(5,9)"}],
            },
            "relationships": [{"end1Id": 1}],
        }
    ]
    result = parse_xmind(_xmind(content), "junk.xmind")
    sheet = result.sheets[0]["content"]
    assert _titles(sheet) == ("", ["Kept"])
    assert sheet["boundaries"] == []
    assert sheet["topics"]["t_root"]["hyperlink"] is None


# ---- native JSON and round trips ----------------------------------------------------------


def _sample_sheets() -> list[dict[str, Any]]:
    return parse_xmind(_sample("launch.xmind"), "launch.xmind").sheets


def test_json_round_trip_keeps_everything() -> None:
    sheets = _sample_sheets()
    text = to_json("Product launch", sheets)
    back = parse_native(text, "launch.json")
    assert back.title == "Product launch"
    assert [s["content"] for s in back.sheets] == [s["content"] for s in sheets]
    # A bare sheet (as stored) imports too; bad ones are refused.
    single = parse_native(json.dumps(sheets[1]["content"]), "risks.json")
    assert single.sheets[0]["content"] == sheets[1]["content"]
    with pytest.raises(UnreadableFileError):
        parse_native('{"format": "other"}', "x.json")
    with pytest.raises(UnreadableFileError):
        parse_native('{"format": "mindforge", "sheets": [{"content": {"topics": {}}}]}', "x.json")


def test_markdown_opml_and_text_round_trip_the_outline() -> None:
    sheets = _sample_sheets()[:1]
    tree = _titles(sheets[0]["content"])
    md = to_markdown("Launch", sheets)
    assert md.startswith("# Product launch\n\nShip it in spring\n")
    assert "- [Blog post](https://example.com/blog)" in md
    md_back = parse_markdown(md, "launch.md").sheets[0]["content"]
    # Floating topics come back as children of the central topic in outline formats.
    expected = (tree[0], [*tree[1], "Loose idea"])
    assert _titles(md_back) == expected
    opml_back = parse_opml(to_opml("Launch", sheets).encode(), "launch.opml")
    assert _titles(opml_back.sheets[0]["content"]) == expected
    opml_root = opml_back.sheets[0]["content"]["topics"]["t_root"]
    assert opml_root["notes"]["text"] == "Ship it in spring"
    txt_back = parse_text(to_text("Launch", sheets), "launch.txt")
    assert _titles(txt_back.sheets[0]["content"]) == expected


def test_markdown_export_writes_tasks_and_multiline_notes() -> None:
    md = parse_markdown("# Root\n- [x] Done thing\n  line one\n  line two\n", "r.md").sheets
    out = to_markdown("Root", md)
    assert "- [x] Done thing\n  line one\n  line two" in out


# ---- API --------------------------------------------------------------------------------


async def _upload(client: AsyncClient, name: str, data: bytes, **form: str) -> Any:
    return await client.post("/api/import", files={"file": (name, data)}, data=form)


async def test_import_creates_a_map_with_every_sheet(auth_client: AsyncClient) -> None:
    res = await _upload(auth_client, "launch.xmind", _sample("launch.xmind"))
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["map"]["title"] == "Product launch"
    assert "1 images" in body["skipped"]
    sheets = (await auth_client.get(f"/api/maps/{body['map']['id']}/sheets")).json()
    assert [s["title"] for s in sheets] == ["Launch", "Risks"]
    # Imported topics are searchable.
    hits = (await auth_client.get("/api/search", params={"q": "blog"})).json()
    assert [h["text"] for h in hits] == ["Blog post"]


async def test_import_each_text_format(auth_client: AsyncClient) -> None:
    for name in ("trip.md", "reading.opml", "garden.txt", "garden-plan.mm"):
        res = await _upload(auth_client, name, _sample(name))
        assert res.status_code == 201, (name, res.text)
    titles = {m["title"] for m in (await auth_client.get("/api/maps")).json()}
    assert {"Trip planning", "Reading list", "Garden", "Garden plan"} <= titles


async def test_import_into_a_folder_and_errors(auth_client: AsyncClient) -> None:
    folder = (await auth_client.post("/api/folders", json={"name": "In"})).json()
    res = await _upload(auth_client, "garden.txt", b"Garden\n\tBeds\n", folder_id=folder["id"])
    assert res.status_code == 201
    assert res.json()["map"]["folder_id"] == folder["id"]

    bad = await _upload(auth_client, "notes.docx", b"PK")
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "import_failed"
    broken = await _upload(auth_client, "x.xmind", b"nope")
    assert broken.status_code == 422
    assert "zip" in broken.json()["error"]["message"]
    other_folder = await _upload(
        auth_client, "g.txt", b"G\n", folder_id="00000000-0000-0000-0000-000000000000"
    )
    assert other_folder.status_code == 404


async def test_import_requires_login(client: AsyncClient) -> None:
    res = await _upload(client, "garden.txt", b"Garden\n")
    assert res.status_code == 401


async def test_export_every_format(auth_client: AsyncClient) -> None:
    res = await _upload(auth_client, "launch.xmind", _sample("launch.xmind"))
    map_id = res.json()["map"]["id"]
    for fmt, ext, start in (
        ("markdown", "md", "# Product launch"),
        ("opml", "opml", "<?xml"),
        ("text", "txt", "Product launch"),
        ("json", "json", "{"),
    ):
        out = await auth_client.get(f"/api/maps/{map_id}/export", params={"format": fmt})
        assert out.status_code == 200, fmt
        assert out.text.startswith(start), fmt
        assert f"Product%20launch.{ext}" in out.headers["content-disposition"]
        assert out.headers["x-content-type-options"] == "nosniff"
    # Both sheets are in the outline exports.
    md = (await auth_client.get(f"/api/maps/{map_id}/export", params={"format": "markdown"})).text
    assert "# Risks" in md
    bad = await auth_client.get(f"/api/maps/{map_id}/export", params={"format": "pdf"})
    assert bad.status_code == 422


async def test_exported_json_imports_back(auth_client: AsyncClient) -> None:
    res = await _upload(auth_client, "launch.xmind", _sample("launch.xmind"))
    map_id = res.json()["map"]["id"]
    exported = await auth_client.get(f"/api/maps/{map_id}/export", params={"format": "json"})
    again = await _upload(auth_client, "launch.json", exported.content)
    assert again.status_code == 201
    first = (await auth_client.get(f"/api/maps/{map_id}/sheets")).json()
    second = (await auth_client.get(f"/api/maps/{again.json()['map']['id']}/sheets")).json()
    for a, b in zip(first, second, strict=True):
        full_a = (await auth_client.get(f"/api/sheets/{a['id']}")).json()
        full_b = (await auth_client.get(f"/api/sheets/{b['id']}")).json()
        assert full_a["content"] == full_b["content"]


PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


async def test_thumbnail_upload_read_and_cleanup(
    auth_client: AsyncClient, _tmp_storage: Path
) -> None:
    created = (await auth_client.post("/api/maps", json={"title": "Thumb"})).json()
    map_id = created["id"]
    assert (await auth_client.get(f"/api/maps/{map_id}/thumbnail")).status_code == 404
    put = await auth_client.put(
        f"/api/maps/{map_id}/thumbnail", files={"file": ("t.png", PNG, "image/png")}
    )
    assert put.status_code == 204
    got = await auth_client.get(f"/api/maps/{map_id}/thumbnail")
    assert got.status_code == 200
    assert got.content == PNG
    assert got.headers["content-type"] == "image/png"
    listed = (await auth_client.get(f"/api/maps/{map_id}")).json()
    assert listed["thumbnail_path"]

    not_png = await auth_client.put(
        f"/api/maps/{map_id}/thumbnail", files={"file": ("t.svg", b"<svg/>", "image/svg+xml")}
    )
    assert not_png.status_code == 415
    too_big = await auth_client.put(
        f"/api/maps/{map_id}/thumbnail", files={"file": ("t.png", PNG + b"\x00" * 1024 * 1024)}
    )
    assert too_big.status_code == 413

    await auth_client.post(f"/api/maps/{map_id}/trash")
    assert (await auth_client.delete(f"/api/maps/{map_id}")).status_code == 204
    assert not _stored_files(_tmp_storage)


async def test_thumbnail_and_export_are_owner_only(client: AsyncClient) -> None:
    await register(client)
    created = (await client.post("/api/maps", json={"title": "Mine"})).json()
    map_id = created["id"]
    await client.put(f"/api/maps/{map_id}/thumbnail", files={"file": ("t.png", PNG)})
    await register(client, "other@example.com")  # the client is now signed in as someone else
    assert (await client.get(f"/api/maps/{map_id}/thumbnail")).status_code == 404
    export = await client.get(f"/api/maps/{map_id}/export", params={"format": "json"})
    assert export.status_code == 404
    put = await client.put(f"/api/maps/{map_id}/thumbnail", files={"file": ("t.png", PNG)})
    assert put.status_code == 404


async def test_export_slides_and_mermaid(auth_client: AsyncClient) -> None:
    import io

    from pptx import Presentation

    res = await _upload(auth_client, "launch.xmind", _sample("launch.xmind"))
    map_id = res.json()["map"]["id"]
    out = await auth_client.get(f"/api/maps/{map_id}/export", params={"format": "pptx"})
    assert out.status_code == 200
    assert out.headers["content-type"].startswith("application/vnd.openxmlformats")
    assert "Product%20launch.pptx" in out.headers["content-disposition"]
    deck = Presentation(io.BytesIO(out.content))
    titles = [s.shapes.title.text for s in deck.slides if s.shapes.title is not None]
    assert titles[0] == "Product launch"
    assert len(titles) > 2  # a title slide, then a slide per main branch

    out = await auth_client.get(f"/api/maps/{map_id}/export", params={"format": "mermaid"})
    assert out.status_code == 200
    assert "Product%20launch.mermaid.md" in out.headers["content-disposition"]
    body = out.text
    assert body.count("```mermaid\nmindmap\n") == 2  # one diagram per sheet
    assert '\n  root(("Product launch"))\n    n1["' in body and "## Risks" in body


def test_mermaid_escapes_labels() -> None:
    from app.exporters.slides import to_mermaid

    content = {
        "rootTopicId": "r",
        "topics": {
            "r": {"id": "r", "title": 'Say "hi" #1', "children": ["a"]},
            "a": {"id": "a", "title": "Line\nbreak", "children": []},
        },
    }
    body = to_mermaid("T", [{"title": "S", "content": content}])
    assert 'root(("Say #quot;hi#quot; #35;1"))' in body
    assert '    n1["Line break"]' in body
