"""Build sheet content from a compact outline (used by the built-in templates and skeletons)."""

import html
from dataclasses import dataclass, field
from typing import Any

from app.services.sheet_defaults import blank_sheet_content


@dataclass
class Node:
    title: str
    children: list["Node"] = field(default_factory=list)
    markers: list[str] = field(default_factory=list)
    labels: list[str] = field(default_factory=list)
    note: str | None = None
    task: dict[str, Any] | None = None
    collapsed: bool = False
    structure: tuple[str, str | None] | None = None
    key: str | None = None


def t(title: str, *children: Node, **extra: Any) -> Node:
    """A topic: `t("Title", t("Child"), markers=[...], note="...")`."""
    return Node(title, list(children), **extra)


@dataclass
class Extras:
    """Boundaries and relationships, pointing at topics by their `key`."""

    boundaries: list[tuple[str, int, int, str]] = field(default_factory=list)
    relationships: list[tuple[str, str, str]] = field(default_factory=list)


def _topic(topic_id: str, parent_id: str | None, node: Node) -> dict[str, Any]:
    topic: dict[str, Any] = blank_sheet_content()["topics"]["t_root"]
    topic.update(id=topic_id, title=node.title, parentId=parent_id, collapsed=node.collapsed)
    topic["markers"] = list(node.markers)
    topic["labels"] = list(node.labels)
    if node.note:
        paragraphs = "".join(f"<p>{html.escape(p)}</p>" for p in node.note.split("\n"))
        topic["notes"] = {"html": paragraphs, "text": node.note}
    if node.task:
        topic["task"] = {"done": False, **node.task}
    if node.structure:
        topic["structureOverride"] = {"type": node.structure[0], "variant": node.structure[1]}
    return topic


def build_sheet(
    root: Node,
    structure: tuple[str, str | None] = ("mindmap", None),
    theme: str = "aurora-light",
    extras: Extras | None = None,
) -> dict[str, Any]:
    content = blank_sheet_content(root.title)
    content["structure"] = {"type": structure[0], "variant": structure[1]}
    content["theme"] = {"id": theme, "overrides": {}}
    topics: dict[str, Any] = {}
    keys: dict[str, str] = {}
    counter = 0

    def add(node: Node, parent_id: str | None) -> str:
        nonlocal counter
        topic_id = "t_root" if parent_id is None else f"t_{counter}"
        counter += 1
        topic = _topic(topic_id, parent_id, node)
        topics[topic_id] = topic
        if node.key:
            keys[node.key] = topic_id
        topic["children"] = [add(child, topic_id) for child in node.children]
        return topic_id

    add(root, None)
    content["topics"] = topics
    extras = extras or Extras()
    content["boundaries"] = [
        {"id": f"b_{i}", "parentId": keys[parent], "range": [start, end], "title": title}
        for i, (parent, start, end, title) in enumerate(extras.boundaries, 1)
    ]
    content["relationships"] = [
        {"id": f"r_{i}", "from": keys[a], "to": keys[b], "label": label, "controlPoints": []}
        for i, (a, b, label) in enumerate(extras.relationships, 1)
    ]
    return content
