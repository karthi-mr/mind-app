"""Markdown: headings and nested lists become topics; other text becomes notes.

Several level-1 headings make one sheet each. Task list items (`- [x]`) become tasks.
"""

import re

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

_HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
_ITEM = re.compile(r"^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$")
_LINK = re.compile(r"!?\[([^\]]*)\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
_EMPHASIS = re.compile(r"(\*\*|__|~~|\*|_|`)(.+?)\1")
_ONLY_LINK = re.compile(r"^\[([^\]]+)\]\(([^)\s]+)\)$")


def _inline(text: str, images: list[int]) -> tuple[str, str | None]:
    """Plain text of a line, and its URL when the whole line is one link."""
    text = text.strip()
    url = None
    if m := _ONLY_LINK.match(text):
        url = safe_url(m.group(2))
    images[0] += len(re.findall(r"!\[", text))
    text = _LINK.sub(lambda m: m.group(1), text)
    for _ in range(3):  # nested emphasis
        text = _EMPHASIS.sub(lambda m: m.group(2), text)
    return clean_title(text), url


def _strip_front_matter(lines: list[str]) -> list[str]:
    if lines and lines[0].strip() == "---":
        for i, line in enumerate(lines[1:], 1):
            if line.strip() in ("---", "..."):
                return lines[i + 1 :]
    return lines


def parse_markdown(text: str, filename: str) -> ImportResult:
    lines = _strip_front_matter(text.replace("\r\n", "\n").replace("\t", "    ").split("\n"))
    problems: list[str] = []
    images = [0]
    tops: list[tuple[int, Node]] = []  # (heading level or 99 for list items, node)
    headings: list[tuple[int, Node]] = []
    items: list[tuple[int, Node]] = []
    last: Node | None = None
    notes: dict[int, list[str]] = {}
    in_code = False

    def attach(node: Node, parent: Node | None, level: int) -> None:
        if parent is None:
            tops.append((level, node))
        else:
            parent.children.append(node)

    for raw in lines:
        if raw.strip().startswith("```") or raw.strip().startswith("~~~"):
            in_code = not in_code
            continue
        if not in_code and (h := _HEADING.match(raw)):
            level = len(h.group(1))
            while headings and headings[-1][0] >= level:
                headings.pop()
            title, url = _inline(h.group(2), images)
            node = Node(title, link=("url", url) if url else None)
            attach(node, headings[-1][1] if headings else None, level)
            headings.append((level, node))
            items = []
            last = node
            continue
        if not in_code and (m := _ITEM.match(raw)):
            indent = len(m.group(1))
            while items and items[-1][0] >= indent:
                items.pop()
            title, url = _inline(m.group(3), images)
            node = Node(title, link=("url", url) if url else None)
            if m.group(2) is not None:
                node.task = {"done": m.group(2).lower() == "x"}
            parent = items[-1][1] if items else (headings[-1][1] if headings else None)
            attach(node, parent, 99)
            items.append((indent, node))
            last = node
            continue
        if last is not None and (raw.strip() or notes.get(id(last))):
            line = raw.strip()
            if line.startswith(">"):
                line = line.lstrip("> ").strip()
            if not in_code:
                line = _inline(line, images)[0]
            notes.setdefault(id(last), []).append(line)
            last.note = clean_note("\n".join(notes[id(last)]))

    if not tops:
        raise UnreadableFileError("No headings or list items were found in this file")
    if images[0]:
        problems.append(f"{images[0]} images (only their descriptions were kept)")

    title = stem(filename)
    h1s = [node for level, node in tops if level == 1]
    if len(h1s) > 1 and len(h1s) == len(tops):
        sheets = [
            {"title": n.title[:200] or f"Sheet {i}", "content": finish(n, problems)}
            for i, n in enumerate(h1s, 1)
        ]
        return ImportResult(h1s[0].title or title, sheets, problems)
    root = root_for([node for _, node in tops], title)
    return ImportResult(
        root.title or title, [{"title": "Sheet 1", "content": finish(root, problems)}], problems
    )
