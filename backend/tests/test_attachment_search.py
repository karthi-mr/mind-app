"""Search inside attached files: reading each format, and finding the topic a file hangs on."""

import io
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from docx import Document
from httpx import AsyncClient
from pptx import Presentation
from sqlalchemy import delete

from app.db import SessionLocal
from app.main import app
from app.models import AttachmentText
from app.services import file_text
from app.services.attachment_index import index_missing
from app.services.file_text import extract_text
from app.services.files import ALLOWED_EXTENSIONS
from app.storage import LocalStorage, get_storage
from tests.test_attachments import _upload
from tests.test_members import _share, other  # noqa: F401 - fixture
from tests.test_sheets import _new_map
from tests.test_tasks_notifications import _put


@pytest.fixture(autouse=True)
def _tmp_storage(tmp_path: Path) -> Iterator[LocalStorage]:
    storage = LocalStorage(str(tmp_path))
    app.dependency_overrides[get_storage] = lambda: storage
    yield storage
    app.dependency_overrides.pop(get_storage, None)


def _pdf(text: str) -> bytes:
    """A one-page PDF with a line of text."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = b"%PDF-1.4\n"
    offsets = []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    xref = len(out)
    out += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % o for o in offsets)
    return out + b"trailer << /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % xref


def _docx(*paragraphs: str) -> bytes:
    doc = Document()
    for p in paragraphs:
        doc.add_paragraph(p)
    table = doc.add_table(rows=1, cols=2)
    table.rows[0].cells[0].text, table.rows[0].cells[1].text = "Supplier", "Northwind"
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _pptx(title: str, notes: str) -> bytes:
    deck = Presentation()
    slide = deck.slides.add_slide(deck.slide_layouts[0])
    slide.shapes.title.text = title
    slide.notes_slide.notes_text_frame.text = notes
    buf = io.BytesIO()
    deck.save(buf)
    return buf.getvalue()


def _zipped(parts: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, body in parts.items():
            z.writestr(name, body)
    return buf.getvalue()


def _mime(ext: str) -> str:
    return ALLOWED_EXTENSIONS[ext]


def test_reads_each_format() -> None:
    assert extract_text(_mime("pdf"), _pdf("Quarterly turnover")) == "Quarterly turnover"
    word = extract_text(_mime("docx"), _docx("First line", "Second line"))
    assert word == "First line Second line Supplier Northwind"
    slides = extract_text(_mime("pptx"), _pptx("Launch plan", "Mention the discount"))
    assert "Launch plan" in slides and "Mention the discount" in slides
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    sheet = _zipped(
        {
            "xl/workbook.xml": f'<workbook {ns}><sheets><sheet name="Costs"/></sheets></workbook>',
            "xl/sharedStrings.xml": f"<sst {ns}><si><t>Rent</t></si><si><r><t>Elec</t></r>"
            "<r><t>tricity</t></r></si></sst>",
            "xl/worksheets/sheet1.xml": f"<worksheet {ns}><sheetData><row><c><v>42</v></c></row>"
            "</sheetData></worksheet>",
        }
    )
    assert extract_text(_mime("xlsx"), sheet) == "Costs Rent Electricity"
    odf = _zipped(
        {
            "content.xml": '<o xmlns:t="urn:t"><t:h>Heading</t:h>'
            "<t:p>Some <t:span>styled</t:span> text</t:p></o>"
        }
    )
    assert extract_text(_mime("odt"), odf) == "Heading Some styled text"
    assert extract_text(_mime("csv"), "பெயர்,விலை\nஅரிசி,60".encode()) == "பெயர்,விலை அரிசி,60"


def test_unreadable_files_have_no_text(monkeypatch: pytest.MonkeyPatch) -> None:
    assert extract_text(_mime("pdf"), b"%PDF-1.7\nnot really") == ""
    assert extract_text(_mime("docx"), b"PK\x03\x04broken") == ""
    assert extract_text(_mime("png"), b"\x89PNG") == ""
    # Entity tricks ("billion laughs") are refused by the XML reader.
    bomb = '<!DOCTYPE x [<!ENTITY a "ha">]><w><p><t>&a;</t></p></w>'
    assert extract_text(_mime("docx"), _zipped({"word/document.xml": bomb})) == ""
    # A part that unpacks to more than the budget isn't read.
    monkeypatch.setattr(file_text, "MAX_UNPACKED", 100)
    big = "<w><p><t>" + "a" * 5000 + "</t></p></w>"
    assert extract_text(_mime("docx"), _zipped({"word/document.xml": big})) == ""


def test_text_is_capped_and_safe_for_the_database() -> None:
    assert len(extract_text(_mime("txt"), b"word " * 100_000)) <= file_text.MAX_CHARS
    assert extract_text(_mime("txt"), b"a\x00b") == "a b"


async def _attach(client: AsyncClient, map_id: str, sheet_id: str, name: str, data: bytes) -> str:
    """Upload a file and put it on the central topic."""
    res = await _upload(client, map_id, name, data)
    assert res.status_code == 201, res.text
    up = res.json()

    def edit(content: dict[str, Any]) -> None:
        content["topics"][content["rootTopicId"]]["attachments"] = [up["id"]]

    await _put(client, sheet_id, edit)
    return str(up["id"])


async def test_finds_the_topic_a_file_is_attached_to(
    auth_client: AsyncClient,
    other: AsyncClient,  # noqa: F811
) -> None:
    map_id, sheet_id = await _new_map(auth_client, "Contracts")
    await _attach(auth_client, map_id, sheet_id, "lease_2026.pdf", _pdf("The landlord repaints"))
    hits = (await auth_client.get("/api/search?q=landl")).json()
    assert len(hits) == 1
    assert hits[0]["file"] == "lease_2026.pdf" and hits[0]["map_id"] == map_id
    assert hits[0]["sheet_id"] == sheet_id and hits[0]["topic_id"]
    assert "landlord" in hits[0]["text"]
    # By its name too; and someone else finds nothing until the map is shared.
    assert (await auth_client.get("/api/search?q=lease")).json()[0]["file"] == "lease_2026.pdf"
    assert (await other.get("/api/search?q=landlord")).json() == []
    await _share(auth_client, map_id, "viewer")
    assert len((await other.get("/api/search?q=landlord")).json()) == 1


async def test_a_file_removed_from_its_topic_is_not_found(auth_client: AsyncClient) -> None:
    map_id, sheet_id = await _new_map(auth_client, "Contracts")
    await _attach(auth_client, map_id, sheet_id, "a.txt", b"marmalade")
    assert len((await auth_client.get("/api/search?q=marmalade")).json()) == 1

    def remove(content: dict[str, Any]) -> None:
        content["topics"][content["rootTopicId"]]["attachments"] = []

    await _put(auth_client, sheet_id, remove)
    assert (await auth_client.get("/api/search?q=marmalade")).json() == []


async def test_older_files_are_read_in_the_background(
    auth_client: AsyncClient, _tmp_storage: LocalStorage
) -> None:
    map_id, sheet_id = await _new_map(auth_client, "Old")
    await _attach(auth_client, map_id, sheet_id, "old.docx", _docx("Heirloom tomatoes"))
    async with SessionLocal() as session:  # as if uploaded before this feature existed
        await session.execute(delete(AttachmentText))
        await session.commit()
    assert (await auth_client.get("/api/search?q=heirloom")).json() == []
    assert await index_missing(_tmp_storage) == 1
    assert len((await auth_client.get("/api/search?q=heirloom")).json()) == 1
    assert await index_missing(_tmp_storage) == 0
