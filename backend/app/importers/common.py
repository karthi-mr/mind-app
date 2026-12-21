"""Shared pieces of the importers: the result, clean-up of text, and final validation."""

import re
from dataclasses import dataclass, field
from typing import Any

from pydantic import ValidationError

from app.schemas.sheet import SheetContent, dump_content
from app.services.sheet_builder import Extras, Node, build_sheet

MAX_TITLE = 10_000
MAX_NOTE = 100_000
_SAFE_URL = re.compile(r"^(https?://\S+|mailto:\S+)$", re.IGNORECASE)


class UnreadableFileError(Exception):
    """The file can't be imported; the message is shown to the user."""


@dataclass
class ImportResult:
    title: str
    sheets: list[dict[str, Any]]  # {"title", "content"}
    skipped: list[str] = field(default_factory=list)


def clean_title(text: str) -> str:
    return " ".join(text.split())[:MAX_TITLE]


def clean_note(text: str | None) -> str | None:
    if not text:
        return None
    lines = [line.rstrip() for line in text.replace("\r\n", "\n").split("\n")]
    joined = "\n".join(lines).strip()
    return joined[:MAX_NOTE] or None


def clean_labels(labels: list[str]) -> list[str]:
    out = [" ".join(label.split())[:100] for label in labels]
    return [label for label in out if label][:50]


def safe_url(url: str | None) -> str | None:
    if not url:
        return None
    url = url.strip()
    return url[:2000] if _SAFE_URL.match(url) else None


def stem(filename: str) -> str:
    base = filename.rsplit("/", 1)[-1]
    return clean_title(base.rsplit(".", 1)[0] if "." in base else base) or "Imported map"


def root_for(tops: list[Node], fallback_title: str) -> Node:
    """One top-level item becomes the central topic; several hang off a new one."""
    if len(tops) == 1:
        return tops[0]
    return Node(fallback_title, tops)


def finish(
    root: Node,
    problems: list[str],
    structure: tuple[str, str | None] = ("mindmap", None),
    extras: Extras | None = None,
) -> dict[str, Any]:
    """Build and validate a sheet exactly as a saved one would be."""
    content = build_sheet(root, structure, extras=extras, problems=problems)
    try:
        return dump_content(SheetContent.model_validate(content))
    except ValidationError as e:
        first = e.errors()[0]
        raise UnreadableFileError(f"The file's content isn't valid: {first['msg']}") from e


def count_topics(node: Node) -> int:
    total, stack = 0, [node]
    while stack:
        current = stack.pop()
        total += 1
        stack.extend(current.children)
    return total
