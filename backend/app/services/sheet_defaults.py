"""Default sheet content. Phase 2 replaces this dict with the typed SheetContent model."""

from typing import Any

SCHEMA_VERSION = 1


def blank_sheet_content(root_title: str = "Central Topic") -> dict[str, Any]:
    return {
        "schemaVersion": SCHEMA_VERSION,
        "rootTopicId": "t_root",
        "structure": {"type": "mindmap", "variant": "balanced"},
        "theme": {"id": "aurora-light", "overrides": {}},
        "topics": {
            "t_root": {
                "id": "t_root",
                "title": root_title,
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
        },
        "relationships": [],
        "boundaries": [],
        "summaries": [],
        "callouts": [],
        "pitch": {"slides": []},
        "floatingTopicIds": [],
        "brainstorm": {"ideas": [], "groups": []},
        "fields": [],
    }
