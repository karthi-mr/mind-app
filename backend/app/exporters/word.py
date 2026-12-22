"""Word export: each sheet as a document section, with headings, notes, pictures and tables.

The central topic is the sheet's title, the next three levels are headings, and anything deeper
is a nested bulleted list. Task details and custom fields follow in a table per sheet.
"""

import io
import re
from html.parser import HTMLParser
from typing import Any

from docx import Document
from docx.document import Document as DocxDocument
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Emu, Pt, RGBColor
from docx.text.paragraph import Paragraph
from PIL import Image

from app.exporters.outline import Sheet, _note, _one_line, _url, walk

HEADING_LEVELS = 3
MAX_WIDTH = Emu(int(6 * 914400))  # inches, inside the default margins
MAX_PIXELS = 40_000_000
_PX = 9525  # EMU per CSS pixel
# Characters XML 1.0 can't hold.
_BAD_XML = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff\ud800-\udfff]")


def _clean(text: str) -> str:
    return _BAD_XML.sub("", text)


class _Notes(HTMLParser):
    """Writes a note's HTML into the document, keeping its lists and simple formatting."""

    _INLINE = {"strong": "bold", "b": "bold", "em": "italic", "i": "italic", "u": "underline"}

    def __init__(self, doc: DocxDocument) -> None:
        super().__init__(convert_charrefs=True)
        self.doc = doc
        self.lists: list[str] = []
        self.on: list[str] = []
        self.paragraph: Paragraph | None = None

    def _start(self, style: str | None = None) -> None:
        self.paragraph = self.doc.add_paragraph(style=style)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in ("ul", "ol"):
            self.lists.append(tag)
        elif tag == "li":
            base = "List Number" if self.lists and self.lists[-1] == "ol" else "List Bullet"
            level = min(len(self.lists), 3)
            self._start(base if level < 2 else f"{base} {level}")
        elif tag == "p":
            # The paragraph inside a list item is the item itself.
            if not (self.lists and self.paragraph is not None and not self.paragraph.runs):
                self._start()
        elif tag in ("h1", "h2", "h3", "h4", "blockquote", "pre"):
            self._start("Quote" if tag == "blockquote" else None)
            if tag.startswith("h"):
                self.on.append("strong")
        elif tag == "br" and self.paragraph is not None:
            self.paragraph.add_run().add_break()
        elif tag in self._INLINE or tag in ("s", "code"):
            self.on.append(tag)

    def handle_endtag(self, tag: str) -> None:
        if tag in ("ul", "ol") and self.lists:
            self.lists.pop()
        name = "strong" if tag in ("h1", "h2", "h3", "h4") else tag
        if name in self.on:
            self.on.reverse()
            self.on.remove(name)
            self.on.reverse()
        if tag in ("p", "li", "h1", "h2", "h3", "h4", "blockquote", "pre"):
            self.paragraph = None

    def handle_data(self, data: str) -> None:
        text = _clean(data)
        if self.paragraph is None:
            if not text.strip():
                return
            self._start()
        assert self.paragraph is not None
        run = self.paragraph.add_run(text)
        for tag in self.on:
            if tag in self._INLINE:
                setattr(run, self._INLINE[tag], True)
            elif tag == "s":
                run.font.strike = True
            elif tag == "code":
                run.font.name = "Courier New"


def _add_note(doc: DocxDocument, topic: dict[str, Any]) -> None:
    text = _note(topic)
    if not text:
        return
    html = str((topic.get("notes") or {}).get("html") or "")
    if html.strip():
        parser = _Notes(doc)
        parser.feed(html)
        parser.close()
    else:
        for line in text.split("\n"):
            doc.add_paragraph(_clean(line))


def _hyperlink(paragraph: Paragraph, url: str, text: str) -> None:
    rel = paragraph.part.relate_to(_clean(url), RELATIONSHIP_TYPE.HYPERLINK, is_external=True)
    link = OxmlElement("w:hyperlink")
    link.set(qn("r:id"), rel)
    run = paragraph.add_run(_clean(text))
    run.font.underline = True
    run.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)
    link.append(run._r)
    paragraph._p.append(link)


def _add_picture(doc: DocxDocument, image: dict[str, Any], data: bytes) -> None:
    """The topic's picture at the size it has on the map; one that can't be read is left out."""
    try:
        with Image.open(io.BytesIO(data)) as picture:
            if picture.width * picture.height > MAX_PIXELS:
                return
            source = io.BytesIO(data)
            if picture.format not in ("PNG", "JPEG", "GIF"):
                source = io.BytesIO()
                picture.convert("RGBA").save(source, "PNG")
                source.seek(0)
        width = min(int(float(image.get("width") or 240) * _PX), int(MAX_WIDTH))
        doc.add_picture(source, width=Emu(width))
    except Exception:  # a damaged picture must not stop the whole export
        return


def format_value(field: dict[str, Any], value: Any) -> str:
    """A custom field value as people read it: "₹1,200", "3.5 h", "Yes"."""
    if value is None or value == "":
        return ""
    if field.get("kind") == "checkbox":
        return "Yes" if value is True else "No"
    if field.get("kind") == "number" and isinstance(value, int | float):
        number = f"{round(float(value), 2):,.2f}".rstrip("0").rstrip(".")
        unit = str(field.get("unit") or "")
        if not unit:
            return number
        return f"{unit}{number}" if len(unit) == 1 and not unit.isalnum() else f"{number} {unit}"
    return _one_line(str(value))


def branch_totals(content: dict[str, Any], field_id: str) -> dict[str, float]:
    """Each topic's own number plus everything under it; topics with none are left out."""
    topics = content["topics"]
    totals: dict[str, float] = {}
    for _, topic in reversed(list(walk(content))):
        numbers = [totals[c] for c in topic.get("children", []) if c in totals]
        own = (topic.get("fields") or {}).get(field_id)
        if isinstance(own, int | float) and not isinstance(own, bool):
            numbers.append(float(own))
        if numbers and topic["id"] in topics:
            totals[topic["id"]] = sum(numbers)
    return totals


def _add_table(doc: DocxDocument, title: str, header: list[str], rows: list[list[str]]) -> None:
    if not rows:
        return
    doc.add_heading(title, level=2)
    table = doc.add_table(rows=1, cols=len(header))
    table.style = "Light Grid Accent 1"
    for cell, text in zip(table.rows[0].cells, header, strict=True):
        cell.text = _clean(text)
    for row in rows:
        for cell, text in zip(table.add_row().cells, row, strict=True):
            cell.text = _clean(text)


def _name(topic: dict[str, Any]) -> str:
    return _one_line(topic.get("title", "")) or "Untitled"


def _tables(doc: DocxDocument, content: dict[str, Any]) -> None:
    topics = [topic for _, topic in walk(content)]
    tasks = []
    for topic in topics:
        if task := topic.get("task"):
            waits = [
                _name(content["topics"][i])
                for i in task.get("after") or []
                if (content["topics"].get(i) or {}).get("task")
            ]
            tasks.append(
                [
                    _name(topic),
                    str(task.get("start") or ""),
                    str(task.get("due") or ""),
                    str(task.get("assignee") or ""),
                    "Done" if task.get("done") else f"{task.get('progress') or 0}%",
                    ", ".join(waits),
                ]
            )
    _add_table(doc, "Tasks", ["Task", "Start", "Due", "Assignee", "Progress", "Waiting for"], tasks)

    fields = content.get("fields") or []
    if not fields:
        return
    totals = {f["id"]: branch_totals(content, f["id"]) for f in fields if f.get("total")}
    rows = []
    for topic in topics:
        values = []
        for f in fields:
            raw = (topic.get("fields") or {}).get(f["id"])
            if f["id"] in totals:
                raw = totals[f["id"]].get(topic["id"])
            values.append(format_value(f, raw))
        if any(values):
            rows.append([_name(topic), *values])
    names = [f"{f['name']} (total)" if f["id"] in totals else f["name"] for f in fields]
    _add_table(doc, "Fields", ["Topic", *names], rows)


def to_docx(title: str, sheets: list[Sheet], images: dict[str, bytes]) -> bytes:
    """`images` holds uploaded pictures by attachment id."""
    doc = Document()
    doc.core_properties.title = _clean(title)[:255]
    doc.core_properties.author = "MindForge"
    doc.styles["Normal"].font.size = Pt(11)
    for index, sheet in enumerate(sheets):
        if index:
            doc.add_page_break()  # type: ignore[no-untyped-call]
        for depth, topic in walk(sheet["content"]):
            text = _clean(_one_line(topic.get("title", "")) or "Untitled")
            if depth == 0:
                paragraph = doc.add_heading("", level=0)
            elif depth <= HEADING_LEVELS:
                paragraph = doc.add_heading("", level=depth)
            else:
                level = min(depth - HEADING_LEVELS, 3)
                paragraph = doc.add_paragraph(
                    style="List Bullet" if level == 1 else f"List Bullet {level}"
                )
            if url := _url(topic):
                _hyperlink(paragraph, url, text)
            else:
                paragraph.add_run(text)
            image = topic.get("image")
            if image and (data := images.get(str(image.get("attachmentId")))):
                _add_picture(doc, image, data)
            if equation := _one_line(topic.get("equation") or ""):
                # Word has no LaTeX: the source, set apart, is better than losing it.
                run = doc.add_paragraph().add_run(_clean(equation))
                run.font.name = "Courier New"
            _add_note(doc, topic)
        _tables(doc, sheet["content"])
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()
