"""Task links, custom fields, the web clipper, voice notes and Word export."""

import io
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from PIL import Image

from app.exporters.word import branch_totals, format_value
from app.main import app
from app.storage import LocalStorage, get_storage
from tests.test_attachments import _upload
from tests.test_sheets import _new_map
from tests.test_tasks_notifications import _add_tasks, _put


@pytest.fixture(autouse=True)
def _tmp_storage(tmp_path: Path) -> Any:
    app.dependency_overrides[get_storage] = lambda: LocalStorage(str(tmp_path))
    yield
    app.dependency_overrides.pop(get_storage, None)


async def _save(client: AsyncClient, sheet_id: str, edit: Any) -> Any:
    sheet = (await client.get(f"/api/sheets/{sheet_id}")).json()
    edit(sheet["content"])
    return await client.put(
        f"/api/sheets/{sheet_id}",
        json={"content": sheet["content"], "revision": sheet["revision"]},
    )


async def test_tasks_say_what_they_wait_for(auth_client: AsyncClient) -> None:
    _, sheet_id = await _new_map(auth_client, "Plan")
    await _put(
        auth_client,
        sheet_id,
        _add_tasks(
            ("t_a", "Design", {"due": "2026-12-01"}),
            ("t_b", "Research", {"due": "2026-12-02", "done": True}),
            # Also waits for a topic that is gone, which is ignored.
            ("t_c", "Build", {"due": "2026-12-10", "after": ["t_a", "t_b", "t_gone"]}),
        ),
    )
    tasks = {t["title"]: t for t in (await auth_client.get("/api/tasks")).json()}
    assert tasks["Build"]["blocked_by"] == ["Design"]
    assert tasks["Design"]["blocked_by"] == []
    await auth_client.patch(f"/api/tasks/{sheet_id}/t_a", json={"done": True})
    tasks = {t["title"]: t for t in (await auth_client.get("/api/tasks")).json()}
    assert tasks["Build"]["blocked_by"] == []


async def test_custom_fields_are_saved_and_checked(auth_client: AsyncClient) -> None:
    _, sheet_id = await _new_map(auth_client, "Budget")

    def good(content: dict[str, Any]) -> None:
        content["fields"] = [
            {"id": "f_cost", "name": "Cost", "kind": "number", "unit": "₹", "total": True},
            {"id": "f_ok", "name": "Approved", "kind": "checkbox"},
        ]
        content["topics"][content["rootTopicId"]]["fields"] = {"f_cost": 12.5, "f_ok": True}

    assert (await _save(auth_client, sheet_id, good)).status_code == 200
    content = (await auth_client.get(f"/api/sheets/{sheet_id}")).json()["content"]
    assert content["fields"][0]["show"] is True
    values = content["topics"][content["rootTopicId"]]["fields"]
    assert values == {"f_cost": 12.5, "f_ok": True} and values["f_ok"] is True

    def twice(content: dict[str, Any]) -> None:
        content["fields"].append(content["fields"][0])

    def odd_id(content: dict[str, Any]) -> None:
        content["fields"][0]["id"] = "<script>"

    assert (await _save(auth_client, sheet_id, twice)).status_code == 422
    assert (await _save(auth_client, sheet_id, odd_id)).status_code == 422


def test_totals_add_up_the_branch() -> None:
    content = {
        "rootTopicId": "r",
        "topics": {
            "r": {"id": "r", "children": ["a", "b"]},
            "a": {"id": "a", "children": ["c"], "fields": {"f_x": 10}},
            "b": {"id": "b", "children": []},
            "c": {"id": "c", "children": [], "fields": {"f_x": 2.5}},
        },
    }
    assert branch_totals(content, "f_x") == {"c": 2.5, "a": 12.5, "r": 12.5}
    money = {"kind": "number", "unit": "₹"}
    assert format_value(money, 1200.0) == "₹1,200"
    assert format_value({"kind": "number", "unit": "h"}, 3.5) == "3.5 h"
    assert format_value({"kind": "number"}, 100) == "100"
    assert format_value({"kind": "checkbox"}, True) == "Yes"


async def test_clip_a_web_page(auth_client: AsyncClient) -> None:
    res = await auth_client.post(
        "/api/capture/clip",
        json={"title": " A  page ", "url": "https://example.com/a", "text": "One <b>\n\nTwo"},
    )
    assert res.status_code == 201 and res.json()["map_title"] == "Inbox"
    sheet = (await auth_client.get(f"/api/maps/{res.json()['map_id']}/sheets")).json()[0]
    content = (await auth_client.get(f"/api/sheets/{sheet['id']}")).json()["content"]
    topic = next(t for t in content["topics"].values() if t["title"] == "A page")
    assert topic["hyperlink"] == {"kind": "url", "target": "https://example.com/a"}
    assert topic["notes"] == {"html": "<p>One &lt;b&gt;</p><p>Two</p>", "text": "One <b>\nTwo"}
    bad = await auth_client.post("/api/capture/clip", json={"url": "javascript:alert(1)"})
    assert bad.status_code == 422
    other = "00000000-0000-0000-0000-000000000000"
    res = await auth_client.post(
        "/api/capture/clip", json={"url": "https://example.com", "map_id": other}
    )
    assert res.status_code == 404


async def test_voice_notes_upload_and_play_in_parts(auth_client: AsyncClient) -> None:
    map_id, _ = await _new_map(auth_client, "Voice")
    data = b"\x1a\x45\xdf\xa3" + bytes(range(96))
    res = await _upload(auth_client, map_id, "Voice note.weba", data)
    assert res.status_code == 201 and res.json()["mime"] == "audio/webm"
    url = res.json()["url"]
    whole = await auth_client.get(url)
    assert whole.status_code == 200 and whole.headers["accept-ranges"] == "bytes"
    part = await auth_client.get(url, headers={"Range": "bytes=4-7"})
    assert part.status_code == 206 and part.content == data[4:8]
    assert part.headers["content-range"] == "bytes 4-7/100"
    assert (await auth_client.get(url, headers={"Range": "bytes=-10"})).content == data[-10:]
    assert (await auth_client.get(url, headers={"Range": "bytes=90-"})).content == data[90:]
    assert (await auth_client.get(url, headers={"Range": "bytes=200-"})).status_code == 416
    m4a = b"\x00\x00\x00\x20ftypM4A " + bytes(20)
    assert (await _upload(auth_client, map_id, "a.m4a", m4a)).json()["mime"] == "audio/mp4"
    assert (await _upload(auth_client, map_id, "a.weba", b"<html>")).status_code == 415


async def test_export_word(auth_client: AsyncClient) -> None:
    from docx import Document

    map_id, sheet_id = await _new_map(auth_client, "Launch")
    picture = io.BytesIO()
    Image.new("RGB", (40, 20), "red").save(picture, "WEBP")
    image = (await _upload(auth_client, map_id, "p.webp", picture.getvalue())).json()
    await _put(
        auth_client,
        sheet_id,
        _add_tasks(("t_a", "Design", {"due": "2026-12-01"}), ("t_b", "Build", {"after": ["t_a"]})),
    )

    def fill(content: dict[str, Any]) -> None:
        a = content["topics"]["t_a"]
        a["notes"] = {
            "html": "<p>Plain <strong>bold</strong></p><ul><li><p>Point</p></li></ul>",
            "text": "Plain bold\nPoint",
        }
        a["hyperlink"] = {"kind": "url", "target": "https://example.com/x"}
        a["image"] = {
            "src": image["url"],
            "attachmentId": image["id"],
            "width": 40,
            "height": 20,
            "placement": "top",
        }
        a["equation"] = "E = mc^2"
        a["fields"] = {"f_cost": 1200}
        content["fields"] = [
            {"id": "f_cost", "name": "Cost", "kind": "number", "unit": "₹", "total": True}
        ]

    assert (await _save(auth_client, sheet_id, fill)).status_code == 200
    res = await auth_client.get(f"/api/maps/{map_id}/export", params={"format": "docx"})
    assert res.status_code == 200 and "Launch.docx" in res.headers["content-disposition"]
    doc = Document(io.BytesIO(res.content))
    styles = {p.text: p.style.name for p in doc.paragraphs}
    assert styles["Build"] == "Heading 1" and styles["Point"] == "List Bullet"
    assert any(r.bold and r.text == "bold" for p in doc.paragraphs for r in p.runs)
    assert len(doc.inline_shapes) == 1
    assert "E = mc^2" in styles
    assert "https://example.com/x" in [r._target for r in doc.part.rels.values() if r.is_external]
    tasks, fields = doc.tables
    assert [c.text for c in tasks.rows[2].cells] == ["Build", "", "", "", "0%", "Design"]
    assert fields.rows[0].cells[1].text == "Cost (total)"
    assert {r.cells[0].text: r.cells[1].text for r in fields.rows}["Design"] == "₹1,200"
