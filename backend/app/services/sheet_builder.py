"""Build sheet content from a compact outline: built-in templates, skeletons and importers."""

import html
from dataclasses import dataclass, field
from typing import Any

from app.services.sheet_defaults import blank_sheet_content

MAX_DEPTH = 100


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
    # ("url", "https://…") or ("topic", <key of another node>).
    link: tuple[str, str] | None = None


def t(title: str, *children: Node, **extra: Any) -> Node:
    """A topic: `t("Title", t("Child"), markers=[...], note="...")`."""
    return Node(title, list(children), **extra)


@dataclass
class Extras:
    """Everything outside the tree, pointing at topics by their `key`."""

    boundaries: list[tuple[str, int, int, str]] = field(default_factory=list)
    relationships: list[tuple[str, str, str]] = field(default_factory=list)
    # (parent key, first child, last child, the summary topic)
    summaries: list[tuple[str, int, int, Node]] = field(default_factory=list)
    # (host key, the callout topic)
    callouts: list[tuple[str, Node]] = field(default_factory=list)
    # (topic, x, y) relative to the central topic
    floating: list[tuple[Node, float, float]] = field(default_factory=list)


def _topic(topic_id: str, parent_id: str | None, node: Node) -> dict[str, Any]:
    topic: dict[str, Any] = blank_sheet_content()["topics"]["t_root"]
    topic.update(id=topic_id, title=node.title, parentId=parent_id, collapsed=node.collapsed)
    topic["markers"] = list(dict.fromkeys(node.markers))[:40]
    topic["labels"] = list(dict.fromkeys(node.labels))[:50]
    if node.note:
        paragraphs = "".join(f"<p>{html.escape(p)}</p>" for p in node.note.split("\n"))
        topic["notes"] = {"html": paragraphs, "text": node.note}
    if node.task is not None:
        topic["task"] = {"done": False, **node.task}
    if node.structure:
        topic["structureOverride"] = {"type": node.structure[0], "variant": node.structure[1]}
    return topic


def limit_depth(root: Node, problems: list[str] | None = None, max_depth: int = MAX_DEPTH) -> None:
    """Topics nested deeper than `max_depth` move up to that level (keeps recursion bounded)."""
    moved = 0
    stack: list[tuple[Node, int]] = [(root, 0)]
    while stack:
        node, depth = stack.pop()
        if depth >= max_depth - 1:
            flat: list[Node] = []
            pending = list(node.children)
            while pending:
                child = pending.pop(0)
                flat.append(child)
                pending.extend(child.children)
                moved += len(child.children)
                child.children = []
            node.children = flat
            continue
        stack.extend((child, depth + 1) for child in node.children)
    if moved and problems is not None:
        problems.append(f"{moved} topics nested more than {max_depth} levels deep were moved up")


def build_sheet(
    root: Node,
    structure: tuple[str, str | None] = ("mindmap", None),
    theme: str = "aurora-light",
    extras: Extras | None = None,
    problems: list[str] | None = None,
) -> dict[str, Any]:
    """Sheet content for an outline. Extras that point at unknown topics or children are
    dropped, with a note in `problems` when given."""
    content = blank_sheet_content(root.title)
    content["structure"] = {"type": structure[0], "variant": structure[1]}
    content["theme"] = {"id": theme, "overrides": {}}
    topics: dict[str, Any] = {}
    keys: dict[str, str] = {}
    links: list[tuple[str, str]] = []
    counter = 1
    dropped = 0

    def add(node: Node, parent_id: str | None, topic_id: str | None = None) -> str:
        nonlocal counter
        if topic_id is None:
            topic_id = f"t_{counter}"
            counter += 1
        topic = _topic(topic_id, parent_id, node)
        topics[topic_id] = topic
        if node.key:
            keys[node.key] = topic_id
        if node.link:
            kind, target = node.link
            if kind == "topic":
                links.append((topic_id, target))
            else:
                topic["hyperlink"] = {"kind": kind, "target": target}
        topic["children"] = [add(child, topic_id) for child in node.children]
        return topic_id

    limit_depth(root, problems)
    add(root, None, "t_root")
    extras = extras or Extras()

    floating_ids: list[str] = []
    for node, x, y in extras.floating:
        limit_depth(node, problems)
        topic_id = add(node, None)
        topics[topic_id].update(isFloating=True, position={"x": x, "y": y})
        floating_ids.append(topic_id)

    def in_range(parent_key: str, start: int, end: int) -> str | None:
        parent_id = keys.get(parent_key)
        if parent_id is None:
            return None
        count = len(topics[parent_id]["children"])
        return parent_id if 0 <= start <= end < count else None

    boundaries: list[dict[str, Any]] = []
    for parent_key, start, end, title in extras.boundaries:
        parent_id = in_range(parent_key, start, end)
        if parent_id is None:
            dropped += 1
            continue
        boundaries.append(
            {
                "id": f"b_{len(boundaries) + 1}",
                "parentId": parent_id,
                "range": [start, end],
                "title": title[:200],
            }
        )

    summaries: list[dict[str, Any]] = []
    for parent_key, start, end, node in extras.summaries:
        parent_id = in_range(parent_key, start, end)
        if parent_id is None:
            dropped += 1
            continue
        limit_depth(node, problems)
        topic_id = add(node, None)
        summaries.append(
            {
                "id": f"s_{len(summaries) + 1}",
                "parentId": parent_id,
                "range": [start, end],
                "topicId": topic_id,
            }
        )

    callouts: list[dict[str, Any]] = []
    for host_key, node in extras.callouts:
        host = keys.get(host_key)
        if host is None:
            dropped += 1
            continue
        limit_depth(node, problems)
        topic_id = add(node, None)
        callouts.append(
            {"id": f"c_{len(callouts) + 1}", "topicId": host, "calloutTopicId": topic_id}
        )

    relationships: list[dict[str, Any]] = []
    for a, b, label in extras.relationships:
        if a not in keys or b not in keys:
            dropped += 1
            continue
        relationships.append(
            {
                "id": f"r_{len(relationships) + 1}",
                "from": keys[a],
                "to": keys[b],
                "label": label[:500],
                "controlPoints": [],
            }
        )

    for topic_id, target_key in links:
        if target_key in keys:
            topics[topic_id]["hyperlink"] = {"kind": "topic", "target": keys[target_key]}
        else:
            dropped += 1

    content.update(
        topics=topics,
        floatingTopicIds=floating_ids,
        boundaries=boundaries,
        summaries=summaries,
        callouts=callouts,
        relationships=relationships,
    )
    if dropped and problems is not None:
        problems.append(f"{dropped} links, boundaries or summaries pointing at missing topics")
    return content
