"""OPML outlines: `text` (or `title`) attributes become topics, `_note` becomes notes."""

from xml.etree.ElementTree import Element

from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException

from app.importers.common import (
    ImportResult,
    UnreadableFileError,
    clean_note,
    clean_title,
    finish,
    root_for,
    safe_url,
    stem,
)
from app.services.sheet_builder import Node


def _node(outline: Element) -> Node:
    """Iterative, so very deep outlines can't exhaust the stack."""
    root = Node("")
    stack = [(outline, root)]
    while stack:
        element, node = stack.pop()
        node.title = clean_title(element.get("text") or element.get("title") or "")
        node.note = clean_note(element.get("_note"))
        url = safe_url(element.get("url") or element.get("htmlUrl"))
        if url:
            node.link = ("url", url)
        for child in element.findall("outline"):
            child_node = Node("")
            node.children.append(child_node)
            stack.append((child, child_node))
    return root


def parse_opml(data: bytes, filename: str) -> ImportResult:
    try:
        doc = ElementTree.fromstring(data)
    except (ElementTree.ParseError, DefusedXmlException) as e:
        raise UnreadableFileError("This isn't a valid OPML file") from e
    body = doc.find("body")
    if doc.tag != "opml" or body is None:
        raise UnreadableFileError("This isn't an OPML file (no <opml> and <body>)")
    tops = [_node(o) for o in body.findall("outline")]
    if not tops:
        raise UnreadableFileError("The outline is empty")
    title = clean_title(doc.findtext("head/title") or "") or stem(filename)
    root = root_for(tops, title)
    problems: list[str] = []
    return ImportResult(title, [{"title": "Sheet 1", "content": finish(root, problems)}], problems)
