""".xmind files: a zip holding `content.json` (a list of sheets with nested topics).

Imported: topics (attached, floating, summary and callout ones), notes, labels, markers (those
with an equivalent), web and topic links, folded branches, structures, relationships,
boundaries and summaries. Not imported (reported): images, styles and themes, and markers with
no equivalent. Older files that only have `content.xml` are refused with a hint.
"""

import io
import json
import re
import zipfile
from typing import Any

from app.importers.common import (
    ImportResult,
    UnreadableFileError,
    clean_labels,
    clean_note,
    clean_title,
    count_topics,
    finish,
    safe_url,
    stem,
)
from app.services.sheet_builder import MAX_DEPTH, Extras, Node

MAX_CONTENT_BYTES = 50 * 1024 * 1024
MAX_ENTRIES = 5000
MAX_SHEETS = 100

_COLORS = {
    "red": "red", "orange": "orange", "yellow": "yellow", "green": "green", "blue": "blue",
    "dark-blue": "blue", "purple": "purple", "gray": "gray", "grey": "gray", "dark-gray": "gray",
}  # fmt: skip
_PROGRESS = {
    "start": 0, "oct": 13, "quarter": 25, "3oct": 38, "half": 50, "5oct": 63, "3quar": 75,
    "7oct": 88, "done": 100,
}  # fmt: skip
_SMILEYS = {
    "smile": "happy", "laugh": "laugh", "angry": "angry", "cry": "sad", "surprise": "surprised",
    "boring": "neutral", "embarrass": "neutral", "love": "love",
}  # fmt: skip
_SYMBOLS = {
    "plus": "check", "right": "check", "minus": "cross", "wrong": "cross",
    "question": "question", "exclam": "exclamation", "info": "info", "heart": "heart",
    "idea": "idea", "pin": "pin", "clock": "clock", "bolt": "bolt",
}  # fmt: skip
_ARROWS = {"up", "down", "left", "right", "up-right", "down-right", "refresh"}

_STRUCTURES: list[tuple[str, tuple[str, str | None]]] = [
    ("map.clockwise", ("mindmap", "clockwise")),
    ("map.anticlockwise", ("mindmap", "anticlockwise")),
    ("map", ("mindmap", None)),
    ("logic.left", ("logic", "left")),
    ("logic", ("logic", "right")),
    ("org-chart.up", ("org", "up")),
    ("org-chart", ("org", "down")),
    ("treetable", ("treeTable", None)),
    ("tree.left", ("tree", "left")),
    ("tree", ("tree", "right")),
    ("brace.left", ("brace", "left")),
    ("brace", ("brace", "right")),
    ("timeline.vertical", ("timeline", "vertical")),
    ("timeline", ("timeline", "horizontal")),
    ("fishbone.lefthead", ("fishbone", "left")),
    ("fishbone", ("fishbone", "right")),
    ("spreadsheet", ("matrix", None)),
]


def map_marker(marker_id: str) -> str | None:
    """Our marker for one of theirs, or None when there's no equivalent."""
    group, _, name = marker_id.lower().partition("-")
    if group == "priority" and name in {str(n) for n in range(1, 10)}:
        return f"priority-{name}"
    if group == "task" and name in _PROGRESS:
        return f"progress-{_PROGRESS[name]}"
    if group in ("flag", "star", "people") and name in _COLORS:
        return f"{'person' if group == 'people' else group}-{_COLORS[name]}"
    if group == "smiley" and name in _SMILEYS:
        return f"smiley-{_SMILEYS[name]}"
    if group == "arrow" and name in _ARROWS:
        return f"arrow-{name}"
    if group == "symbol" and name in _SYMBOLS:
        return f"symbol-{_SYMBOLS[name]}"
    return None


def map_structure(structure_class: Any) -> tuple[str, str | None] | None:
    if not isinstance(structure_class, str):
        return None
    name = structure_class.lower().removeprefix("org.xmind.ui.")
    name = name.replace("leftheaded", "lefthead").replace("rightheaded", "righthead")
    for prefix, structure in _STRUCTURES:
        if name.startswith(prefix):
            return structure
    return None


def _range(value: Any) -> tuple[int, int] | None:
    if not isinstance(value, str):
        return None
    m = re.fullmatch(r"\(\s*(\d+)\s*,\s*(\d+)\s*\)", value.strip())
    return (int(m.group(1)), int(m.group(2))) if m else None


def _list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


class _Sheet:
    """Converts one sheet's topics, collecting what couldn't be brought over."""

    def __init__(self) -> None:
        self.extras = Extras()
        self.images = 0
        self.markers_skipped = 0
        self.styled = False
        self.seen = 0

    def node(self, topic: dict[str, Any]) -> Node:
        node = Node(clean_title(str(topic.get("title") or "")))
        if isinstance(topic.get("id"), str):
            node.key = topic["id"]
        node.note = clean_note(
            str(_dict(_dict(topic.get("notes")).get("plain")).get("content") or "")
        )
        node.labels = clean_labels([str(x) for x in _list(topic.get("labels"))])
        for marker in _list(topic.get("markers")):
            mapped = map_marker(str(_dict(marker).get("markerId") or ""))
            if mapped:
                node.markers.append(mapped)
            else:
                self.markers_skipped += 1
        href = topic.get("href")
        if isinstance(href, str):
            if href.startswith("xmind:#"):
                node.link = ("topic", href.removeprefix("xmind:#"))
            elif url := safe_url(href):
                node.link = ("url", url)
        node.collapsed = topic.get("branch") == "folded"
        node.structure = map_structure(topic.get("structureClass"))
        if topic.get("image"):
            self.images += 1
        if topic.get("style"):
            self.styled = True
        return node

    def convert(self, root_topic: dict[str, Any]) -> Node:
        """Walk the topic tree iteratively (deep files can't exhaust the stack)."""
        root = self.node(root_topic)
        # (source topic, its node, parent node key, index among parent's children, depth)
        stack: list[tuple[dict[str, Any], Node, str | None, int, int]] = [
            (root_topic, root, None, 0, 0)
        ]
        while stack:
            topic, node, parent_key, index, depth = stack.pop()
            self.seen += 1
            children = _dict(topic.get("children"))
            for i, child in enumerate(_list(children.get("attached"))):
                if isinstance(child, dict):
                    child_node = self.node(child)
                    node.children.append(child_node)
                    stack.append((child, child_node, node.key, i, depth + 1))
            for child in _list(children.get("detached")):
                if isinstance(child, dict):
                    pos = _dict(child.get("position"))
                    x, y = float(pos.get("x", 0) or 0), float(pos.get("y", 0) or 0)
                    child_node = self.node(child)
                    self.extras.floating.append((child_node, x, y))
                    stack.append((child, child_node, None, 0, 1))
            for child in _list(children.get("callout")):
                if isinstance(child, dict) and node.key:
                    child_node = self.node(child)
                    self.extras.callouts.append((node.key, child_node))
                    stack.append((child, child_node, None, 0, 1))
            summary_topics = {
                c.get("id"): c for c in _list(children.get("summary")) if isinstance(c, dict)
            }
            for summary in _list(topic.get("summaries")):
                summary = _dict(summary)
                rng = _range(summary.get("range"))
                source = summary_topics.get(summary.get("topicId"))
                if rng and source and node.key:
                    child_node = self.node(source)
                    self.extras.summaries.append((node.key, rng[0], rng[1], child_node))
                    stack.append((source, child_node, None, 0, 1))
            for boundary in _list(topic.get("boundaries")):
                boundary = _dict(boundary)
                title = clean_title(str(boundary.get("title") or ""))
                if boundary.get("range") == "master":
                    if parent_key:
                        self.extras.boundaries.append((parent_key, index, index, title))
                elif (rng := _range(boundary.get("range"))) and node.key:
                    self.extras.boundaries.append((node.key, rng[0], rng[1], title))
            if depth > MAX_DEPTH * 10:
                raise UnreadableFileError("The map is nested too deeply to import")
        return root


def _read_content(data: bytes) -> Any:
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as e:
        raise UnreadableFileError(
            "This isn't a valid .xmind file (it should be a zip archive)"
        ) from e
    with archive:
        names = archive.namelist()
        if len(names) > MAX_ENTRIES:
            raise UnreadableFileError("The file holds too many entries")
        if "content.json" not in names:
            if "content.xml" in names:
                raise UnreadableFileError(
                    "This .xmind file uses an older format (content.xml) that can't be imported. "
                    "Export it as OPML or Markdown from the app that made it, then import that."
                )
            raise UnreadableFileError("No content.json was found in this .xmind file")
        info = archive.getinfo("content.json")
        if info.file_size > MAX_CONTENT_BYTES:
            raise UnreadableFileError("The map in this file is too large to import")
        with archive.open(info) as f:
            raw = f.read(MAX_CONTENT_BYTES + 1)  # don't trust the header's size
        if len(raw) > MAX_CONTENT_BYTES:
            raise UnreadableFileError("The map in this file is too large to import")
    try:
        return json.loads(raw.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError) as e:
        raise UnreadableFileError("The map inside this .xmind file can't be read") from e


def parse_xmind(data: bytes, filename: str) -> ImportResult:
    content = _read_content(data)
    raw_sheets = [
        s for s in _list(content) if isinstance(s, dict) and isinstance(s.get("rootTopic"), dict)
    ]
    if not raw_sheets:
        raise UnreadableFileError("No sheets were found in this .xmind file")
    if len(raw_sheets) > MAX_SHEETS:
        raise UnreadableFileError(f"The file has more than {MAX_SHEETS} sheets")

    problems: list[str] = []
    images = markers = 0
    styled = False
    sheets: list[dict[str, Any]] = []
    for i, raw in enumerate(raw_sheets, 1):
        converter = _Sheet()
        root = converter.convert(raw["rootTopic"])
        for rel in _list(raw.get("relationships")):
            rel = _dict(rel)
            a, b = rel.get("end1Id"), rel.get("end2Id")
            if isinstance(a, str) and isinstance(b, str):
                label = clean_title(str(rel.get("title") or ""))
                converter.extras.relationships.append((a, b, label))
        structure = root.structure or ("mindmap", None)
        root.structure = None  # the central topic's structure is the sheet's
        if count_topics(root) > 20_000:
            raise UnreadableFileError(f"Sheet {i} has more than 20,000 topics")
        content_ = finish(root, problems, structure, converter.extras)
        sheets.append(
            {
                "title": clean_title(str(raw.get("title") or ""))[:200] or f"Sheet {i}",
                "content": content_,
            }
        )
        images += converter.images
        markers += converter.markers_skipped
        styled = styled or converter.styled or bool(raw.get("theme"))

    if images:
        problems.append(f"{images} images")
    if markers:
        problems.append(f"{markers} markers with no equivalent here")
    if styled:
        problems.append("Topic styles and themes (our default theme is used)")
    first_root = sheets[0]["content"]["topics"]["t_root"]["title"]
    return ImportResult(first_root or stem(filename), sheets, problems)
