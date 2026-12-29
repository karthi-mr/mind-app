"""Reading the words out of attached files, so search can find them.

Everything here handles files people uploaded, so each reader has limits: how much it unpacks,
how many pages it reads, how long it may take and how much text it keeps. A file that can't be
read (damaged, or locked with a password) simply has no searchable text.
"""

import logging
import re
import time
import zipfile
from collections.abc import Iterator
from io import BytesIO

from defusedxml.ElementTree import iterparse
from pypdf import PdfReader

logger = logging.getLogger("app.file_text")

MAX_CHARS = 200_000
MAX_PAGES = 500
MAX_SECONDS = 20.0
MAX_UNPACKED = 20 * 1024 * 1024

_OFFICE = "application/vnd.openxmlformats-officedocument."
_ODF = "application/vnd.oasis.opendocument."
_TEXT = {"text/plain", "text/markdown", "text/csv", "application/json"}

# Which parts of the zip hold text, per file type.
_ZIP_PARTS: dict[str, re.Pattern[str]] = {
    f"{_OFFICE}wordprocessingml.document": re.compile(
        r"word/(document|footnotes|endnotes|header\d*|footer\d*)\.xml"
    ),
    f"{_OFFICE}presentationml.presentation": re.compile(
        r"ppt/(slides/slide|notesSlides/notesSlide)\d+\.xml"
    ),
    f"{_OFFICE}spreadsheetml.sheet": re.compile(
        r"xl/(sharedStrings|workbook|worksheets/sheet\d+)\.xml"
    ),
    f"{_ODF}text": re.compile(r"content\.xml"),
    f"{_ODF}spreadsheet": re.compile(r"content\.xml"),
    f"{_ODF}presentation": re.compile(r"content\.xml"),
}
# Elements that end a line or cell; runs of text inside one can be pieces of the same word.
_BREAKS = {"p", "tc", "si"}

READABLE = frozenset({"application/pdf", *_TEXT, *_ZIP_PARTS})


def _pdf(data: bytes, deadline: float) -> Iterator[str]:
    reader = PdfReader(BytesIO(data))
    for number, page in enumerate(reader.pages):
        if number >= MAX_PAGES or time.monotonic() > deadline:
            return
        yield page.extract_text() + "\n"


def _zip(data: bytes, wanted: re.Pattern[str], deadline: float) -> Iterator[str]:
    budget = MAX_UNPACKED
    with zipfile.ZipFile(BytesIO(data)) as archive:
        for info in archive.infolist():
            if not wanted.fullmatch(info.filename):
                continue
            # Read no more than the budget, whatever size the archive claims.
            with archive.open(info) as part:
                xml = part.read(budget + 1)
            budget -= len(xml)
            if budget < 0:
                return
            yield from _xml_text(xml, info.filename, deadline)


def _xml_text(xml: bytes, name: str, deadline: float) -> Iterator[str]:
    for _, element in iterparse(BytesIO(xml)):
        if time.monotonic() > deadline:
            return
        tag = element.tag.rsplit("}", 1)[-1]
        if name == "content.xml":  # OpenDocument: text sits directly in paragraphs
            if tag in {"p", "h"}:
                yield "".join(element.itertext()) + "\n"
        elif name == "xl/workbook.xml":  # only the names of the sheets
            if tag == "sheet":
                yield f"{element.get('name') or ''}\n"
        elif tag == "t":
            yield element.text or ""
        elif tag in {"br", "tab"}:
            yield " "
        elif tag in _BREAKS or tag == "is":
            yield "\n"


def _readable(parts: Iterator[str], mime: str) -> Iterator[str]:
    """The pieces up to the first problem: a file damaged halfway keeps its first half."""
    try:
        yield from parts
    except Exception as exc:  # damaged files make the readers raise many kinds of error
        logger.info("Could not read all of a %s attachment: %s", mime, type(exc).__name__)


def extract_text(mime: str, data: bytes) -> str:
    """The words in a file; "" when it has none or can't be read. Slow: run it in a thread."""
    deadline = time.monotonic() + MAX_SECONDS
    if mime in _TEXT:
        parts = iter([data[: MAX_CHARS * 4].decode("utf-8", "ignore")])
    elif mime == "application/pdf":
        parts = _pdf(data, deadline)
    elif mime in _ZIP_PARTS:
        parts = _zip(data, _ZIP_PARTS[mime], deadline)
    else:
        return ""
    kept: list[str] = []
    size = 0
    for part in _readable(parts, mime):
        kept.append(part)
        size += len(part)
        if size >= MAX_CHARS:
            break
    # Postgres refuses NUL characters and lone surrogates.
    text = "".join(kept).replace("\x00", " ").encode("utf-8", "ignore").decode()
    return re.sub(r"\s+", " ", text).strip()[:MAX_CHARS]
