"""Plain indented text: one topic per line, indentation (tabs or spaces) gives the depth."""

import re

from app.importers.common import (
    ImportResult,
    UnreadableFileError,
    clean_title,
    finish,
    root_for,
    stem,
)
from app.services.sheet_builder import Node

_BULLET = re.compile(r"^(?:[-*+•◦▪]|\d+[.)])\s+")


def parse_text(text: str, filename: str) -> ImportResult:
    problems: list[str] = []
    tops: list[Node] = []
    stack: list[tuple[int, Node]] = []
    for raw in text.replace("\r\n", "\n").split("\n"):
        if not raw.strip():
            continue
        expanded = raw.replace("\t", "    ")
        indent = len(expanded) - len(expanded.lstrip(" "))
        title = clean_title(_BULLET.sub("", expanded.strip()))
        node = Node(title)
        while stack and stack[-1][0] >= indent:
            stack.pop()
        if stack:
            stack[-1][1].children.append(node)
        else:
            tops.append(node)
        stack.append((indent, node))
    if not tops:
        raise UnreadableFileError("The file is empty")
    root = root_for(tops, stem(filename))
    return ImportResult(
        root.title, [{"title": "Sheet 1", "content": finish(root, problems)}], problems
    )
