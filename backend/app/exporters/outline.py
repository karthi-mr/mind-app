"""Text exports of a whole map (every sheet): Markdown, OPML, indented text and our JSON.

Each one walks the tree iteratively, so a very deep map can't exhaust the stack.
"""

import json
import re
from collections.abc import Iterator
from typing import Any
from xml.sax.saxutils import quoteattr

from app.importers.native import FORMAT, VERSION

Sheet = dict[str, Any]  # {"title", "content"}

_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def walk(content: dict[str, Any]) -> Iterator[tuple[int, dict[str, Any]]]:
    """(depth, topic) in reading order: the tree, then floating topics at depth 1."""
    topics = content["topics"]
    starts = [content["rootTopicId"], *content.get("floatingTopicIds", [])]
    for n, start in enumerate(starts):
        stack = [(0 if n == 0 else 1, start)]
        while stack:
            depth, tid = stack.pop()
            topic = topics.get(tid)
            if topic is None:
                continue
            yield depth, topic
            stack.extend((depth + 1, child) for child in reversed(topic.get("children", [])))


def _one_line(text: str) -> str:
    return " ".join(_CONTROL.sub("", str(text)).split())


def _note(topic: dict[str, Any]) -> str:
    notes = topic.get("notes") or {}
    return _CONTROL.sub("", str(notes.get("text") or "")).strip()


def _url(topic: dict[str, Any]) -> str | None:
    link = topic.get("hyperlink") or {}
    return str(link["target"]) if link.get("kind") == "url" else None


def to_markdown(title: str, sheets: list[Sheet]) -> str:
    """Each sheet's central topic is a heading; its branches are nested list items."""
    out: list[str] = []
    for sheet in sheets:
        for depth, topic in walk(sheet["content"]):
            text = _one_line(topic.get("title", "")) or "Untitled"
            if (url := _url(topic)) is not None:
                text = f"[{text}]({url})"
            if depth == 0:
                out += [f"# {text}", ""]
                indent = ""
            else:
                indent = "  " * (depth - 1)
                task = topic.get("task")
                box = ("[x] " if task.get("done") else "[ ] ") if task else ""
                out.append(f"{indent}- {box}{text}")
                indent += "  "
            if note := _note(topic):
                out += [f"{indent}{line}".rstrip() for line in note.split("\n")]
                if depth == 0:
                    out.append("")
        out.append("")
    return "\n".join(out).rstrip() + "\n"


def to_text(title: str, sheets: list[Sheet]) -> str:
    """One topic per line, indented with tabs; sheets separated by a blank line."""
    blocks = []
    for sheet in sheets:
        lines = [
            "\t" * depth + (_one_line(topic.get("title", "")) or "Untitled")
            for depth, topic in walk(sheet["content"])
        ]
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks) + "\n"


def to_opml(title: str, sheets: list[Sheet]) -> str:
    out = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<opml version="2.0">',
        f"  <head><title>{_xml_text(title)}</title></head>",
        "  <body>",
    ]
    for sheet in sheets:
        open_depths: list[int] = []
        for depth, topic in walk(sheet["content"]):
            while open_depths and open_depths[-1] >= depth:
                out.append("    " + "  " * open_depths.pop() + "</outline>")
            attrs = f"text={quoteattr(_one_line(topic.get('title', '')))}"
            if note := _note(topic):
                attrs += f" _note={quoteattr(note)}"
            if (url := _url(topic)) is not None:
                attrs += f" url={quoteattr(url)}"
            out.append("    " + "  " * depth + f"<outline {attrs}>")
            open_depths.append(depth)
        while open_depths:
            out.append("    " + "  " * open_depths.pop() + "</outline>")
    out += ["  </body>", "</opml>"]
    return "\n".join(out) + "\n"


def to_json(title: str, sheets: list[Sheet]) -> str:
    doc = {
        "format": FORMAT,
        "version": VERSION,
        "title": title,
        "sheets": [{"title": s["title"], "content": s["content"]} for s in sheets],
    }
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


def _xml_text(text: str) -> str:
    return quoteattr(text)[1:-1]


EXPORTERS = {
    "markdown": (to_markdown, "md", "text/markdown"),
    "opml": (to_opml, "opml", "text/x-opml"),
    "text": (to_text, "txt", "text/plain"),
    "json": (to_json, "json", "application/json"),
}
