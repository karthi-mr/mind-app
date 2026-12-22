"""Upgrade stored sheet JSON to the current schemaVersion, one step at a time.

Add a function to MIGRATIONS for every schemaVersion bump; mirror it in
frontend/src/types/migrations.ts.
"""

import copy
from collections.abc import Callable
from typing import Any

from app.schemas.sheet import SCHEMA_VERSION

Content = dict[str, Any]

_TOPIC_DEFAULTS: dict[str, Any] = {
    "parentId": None,
    "children": [],
    "collapsed": False,
    "structureOverride": None,
    "style": {},
    "notes": None,
    "labels": [],
    "markers": [],
    "image": None,
    "hyperlink": None,
    "attachments": [],
    "equation": None,
    "task": None,
    "comments": [],
    "fields": {},
    "offset": None,
    "isFloating": False,
    "position": None,
}

_SHEET_DEFAULTS: dict[str, Any] = {
    "structure": {"type": "mindmap", "variant": "balanced"},
    "theme": {"id": "aurora-light", "overrides": {}},
    "relationships": [],
    "boundaries": [],
    "summaries": [],
    "callouts": [],
    "pitch": {"slides": []},
    "floatingTopicIds": [],
    "fields": [],
}


def _v0_to_v1(content: Content) -> Content:
    """Pre-versioned content: fill in every field that version 1 requires."""
    for key, value in _SHEET_DEFAULTS.items():
        content.setdefault(key, copy.deepcopy(value))
    for topic_id, topic in content.get("topics", {}).items():
        topic.setdefault("id", topic_id)
        topic.setdefault("title", "")
        for key, value in _TOPIC_DEFAULTS.items():
            topic.setdefault(key, copy.deepcopy(value))
    content["schemaVersion"] = 1
    return content


MIGRATIONS: dict[int, Callable[[Content], Content]] = {0: _v0_to_v1}


def migrate_content(raw: Content) -> Content:
    content = copy.deepcopy(raw)
    version = int(content.get("schemaVersion", 0))
    if version > SCHEMA_VERSION:
        raise ValueError(f"schemaVersion {version} is newer than this server ({SCHEMA_VERSION})")
    while version < SCHEMA_VERSION:
        content = MIGRATIONS[version](content)
        version += 1
    return content
