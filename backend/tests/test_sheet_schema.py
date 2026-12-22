import copy
from typing import Any

import pytest
from pydantic import ValidationError

from app.schemas.sheet import SheetContent, dump_content
from app.services.sheet_defaults import blank_sheet_content
from app.services.sheet_migrations import migrate_content


def topic(tid: str, parent: str | None, children: list[str] | None = None) -> dict[str, Any]:
    t = copy.deepcopy(blank_sheet_content()["topics"]["t_root"])
    t.update({"id": tid, "title": tid, "parentId": parent, "children": children or []})
    return t


def sheet_with(*topics: dict[str, Any], **extra: Any) -> dict[str, Any]:
    content = blank_sheet_content()
    content["topics"] = {t["id"]: t for t in topics}
    content.update(extra)
    return content


def test_blank_sheet_is_valid_and_round_trips() -> None:
    blank = blank_sheet_content()
    model = SheetContent.model_validate(blank)
    assert dump_content(model) == blank


def test_style_dumps_only_set_fields() -> None:
    content = sheet_with(topic("t_root", None))
    content["topics"]["t_root"]["style"] = {"fill": "#fff", "fontSize": 18}
    dumped = dump_content(SheetContent.model_validate(content))
    assert dumped["topics"]["t_root"]["style"] == {"fill": "#fff", "fontSize": 18}


def test_relationship_uses_from_key() -> None:
    content = sheet_with(
        topic("t_root", None, ["a", "b"]),
        topic("a", "t_root"),
        topic("b", "t_root"),
        relationships=[{"id": "r1", "from": "a", "to": "b"}],
    )
    dumped = dump_content(SheetContent.model_validate(content))
    assert dumped["relationships"][0]["from"] == "a"


@pytest.mark.parametrize(
    ("topics", "message"),
    [
        ([topic("t_root", None, ["x"])], "unknown child"),
        ([topic("t_root", None, ["a"]), topic("a", "b")], "parentId does not match"),
        ([topic("t_root", None), topic("a", "t_root")], "unreachable"),
        ([topic("t_root", None, ["a", "a"]), topic("a", "t_root")], "more than once"),
        ([topic("t_root", "a", ["a"]), topic("a", "t_root", ["t_root"])], "must not have a parent"),
    ],
)
def test_integrity_errors(topics: list[dict[str, Any]], message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        SheetContent.model_validate(sheet_with(*topics))


def test_unknown_fields_are_rejected() -> None:
    content = blank_sheet_content()
    content["topics"]["t_root"]["colour"] = "red"
    with pytest.raises(ValidationError):
        SheetContent.model_validate(content)


def test_floating_topics_are_allowed_roots() -> None:
    content = sheet_with(topic("t_root", None), topic("f", None), floatingTopicIds=["f"])
    SheetContent.model_validate(content)


def test_migrate_v0_fills_defaults() -> None:
    legacy = {
        "rootTopicId": "r",
        "topics": {"r": {"title": "Old", "children": ["c"]}, "c": {"title": "C", "parentId": "r"}},
    }
    migrated = migrate_content(legacy)
    assert migrated["schemaVersion"] == 1
    model = SheetContent.model_validate(migrated)
    assert model.topics["c"].parent_id == "r"
    assert "schemaVersion" not in legacy  # input untouched


def test_migrate_rejects_future_versions() -> None:
    with pytest.raises(ValueError, match="newer"):
        migrate_content({"schemaVersion": 99})


def _root_with(**fields: Any) -> dict[str, Any]:
    root = topic("t_root", None)
    root.update(fields)
    return sheet_with(root)


VALID_ATTACHMENT = "0f8fad5b-d9cb-469f-a165-70867728950e"


@pytest.mark.parametrize(
    "fields",
    [
        {"hyperlink": {"kind": "url", "target": "https://example.com/a?b=1"}},
        {"hyperlink": {"kind": "url", "target": "mailto:someone@example.com"}},
        {"hyperlink": {"kind": "topic", "target": "t_root"}},
        {"image": {"src": f"/api/attachments/{VALID_ATTACHMENT}", "width": 120, "height": 80}},
        {"image": {"src": "/stickers/rocket.svg", "width": 64, "height": 64}},
        {"markers": ["priority-1", "flag-red", "progress-50"], "labels": ["Urgent", "Q3"]},
        {"task": {"start": "2026-01-05", "due": "2026-02-01", "progress": 40, "done": False}},
        {"equation": "E = mc^2", "attachments": [VALID_ATTACHMENT]},
        {"comments": [{"id": "c1", "text": "Looks good", "createdAt": "2026-12-21T10:00:00Z"}]},
    ],
)
def test_valid_topic_content(fields: dict[str, Any]) -> None:
    SheetContent.model_validate(_root_with(**fields))


@pytest.mark.parametrize(
    "fields",
    [
        {"hyperlink": {"kind": "url", "target": "javascript:alert(1)"}},
        {"hyperlink": {"kind": "url", "target": "data:text/html,<script>"}},
        {"image": {"src": "data:image/png;base64,AAAA", "width": 10, "height": 10}},
        {"image": {"src": "http://example.com/x.png", "width": 10, "height": 10}},
        {"image": {"src": "/stickers/../api/x.svg", "width": 10, "height": 10}},
        {"image": {"src": "/stickers/rocket.svg?x=1", "width": 10, "height": 10}},
        {"markers": ["Bad Marker"]},
        {"labels": ["   "]},
        {"task": {"due": "next tuesday"}},
        {"attachments": ["../../etc/passwd"]},
        {"comments": [{"id": "c1", "text": "", "createdAt": "2026-12-21"}]},
    ],
)
def test_unsafe_or_invalid_topic_content_is_rejected(fields: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        SheetContent.model_validate(_root_with(**fields))


def _extras_sheet(**extra: Any) -> dict[str, Any]:
    return sheet_with(
        topic("t_root", None, ["a", "b", "c"]),
        topic("a", "t_root"),
        topic("b", "t_root"),
        topic("c", "t_root"),
        topic("t_sum", None),
        topic("t_call", None),
        **extra,
    )


def test_relationships_boundaries_summaries_callouts_are_valid() -> None:
    content = _extras_sheet(
        relationships=[
            {
                "id": "r1",
                "from": "a",
                "to": "c",
                "label": "depends on",
                "controlPoints": [{"x": 10, "y": -40}, {"x": -5, "y": -40}],
                "style": {"color": "#336699", "dash": "dotted", "arrowStart": True},
            }
        ],
        boundaries=[
            {
                "id": "b1",
                "parentId": "t_root",
                "range": [0, 1],
                "title": "Phase 1",
                "style": {"shape": "wave"},
            }
        ],
        summaries=[{"id": "s1", "parentId": "t_root", "range": [1, 2], "topicId": "t_sum"}],
        callouts=[{"id": "c1", "topicId": "b", "calloutTopicId": "t_call"}],
    )
    dumped = dump_content(SheetContent.model_validate(content))
    assert dumped["relationships"][0]["style"] == {
        "color": "#336699",
        "dash": "dotted",
        "arrowStart": True,
    }
    assert dumped["boundaries"][0]["range"] == [0, 1]


@pytest.mark.parametrize(
    "extra",
    [
        {"boundaries": [{"id": "b1", "parentId": "t_root", "range": [1, 0], "title": ""}]},
        {"boundaries": [{"id": "b1", "parentId": "t_root", "range": [0, 3], "title": ""}]},
        {"summaries": [{"id": "s1", "parentId": "a", "range": [0, 0], "topicId": "t_sum"}]},
        {
            "relationships": [
                {"id": "r1", "from": "a", "to": "b", "controlPoints": [{"x": 0, "y": 0}] * 3}
            ]
        },
    ],
)
def test_bad_group_ranges_and_curves_are_rejected(extra: dict[str, Any]) -> None:
    content = _extras_sheet(**extra)
    # Keep the detached topics reachable for the cases that don't declare them.
    content.setdefault(
        "summaries", [{"id": "s0", "parentId": "t_root", "range": [0, 0], "topicId": "t_sum"}]
    )
    content.setdefault("callouts", [{"id": "c0", "topicId": "a", "calloutTopicId": "t_call"}])
    with pytest.raises(ValidationError):
        SheetContent.model_validate(content)


def test_theme_overrides_are_typed() -> None:
    content = sheet_with(topic("t_root", None))
    content["theme"] = {
        "id": "grove-dark",
        "overrides": {
            "mode": "dark",
            "rainbow": True,
            "background": "#102030",
            "pattern": "grid",
            "compact": True,
        },
    }
    dumped = dump_content(SheetContent.model_validate(content))
    assert dumped["theme"]["overrides"]["background"] == "#102030"
    for pattern in ["lines", "cross", "dots", "none"]:
        content["theme"]["overrides"] = {"pattern": pattern}
        SheetContent.model_validate(content)
    for bad in [{"background": "red"}, {"pattern": "stripes"}, {"siblingGap": -1}, {"unknown": 1}]:
        content["theme"]["overrides"] = bad
        with pytest.raises(ValidationError):
            SheetContent.model_validate(content)


@pytest.mark.parametrize(
    "style",
    [
        {"fill": "url(javascript:alert(1))"},
        {"color": "red; background: url(x)"},
        {"lineColor": "#12"},
        {"fontFamily": "x</text><script>"},
    ],
)
def test_style_colours_and_fonts_must_be_safe(style: dict[str, Any]) -> None:
    content = sheet_with(topic("t_root", None))
    content["topics"]["t_root"]["style"] = style
    with pytest.raises(ValidationError):
        SheetContent.model_validate(content)


def test_brainstorm_board_round_trips() -> None:
    content = sheet_with(
        topic("t_root", None),
        brainstorm={
            "ideas": [
                {"id": "i1", "text": "Pizza", "groupId": "g1"},
                {"id": "i2", "text": "Loose", "groupId": None},
            ],
            "groups": [{"id": "g1", "title": "Food"}],
        },
    )
    dumped = dump_content(SheetContent.model_validate(content))
    assert dumped["brainstorm"]["ideas"][0] == {"id": "i1", "text": "Pizza", "groupId": "g1"}
    assert dumped["brainstorm"]["groups"] == [{"id": "g1", "title": "Food"}]


def test_sheets_saved_before_the_board_still_load() -> None:
    content = sheet_with(topic("t_root", None))
    del content["brainstorm"]
    assert SheetContent.model_validate(content).brainstorm.ideas == []


@pytest.mark.parametrize(
    "board",
    [
        {"ideas": [{"id": "i1", "text": "x", "groupId": "missing"}], "groups": []},
        {"ideas": [{"id": "i1", "text": "x"}, {"id": "i1", "text": "y"}], "groups": []},
        {"ideas": [], "groups": [{"id": "g", "title": "a"}, {"id": "g", "title": "b"}]},
        {"ideas": [{"id": "i1", "text": "x" * 2001}], "groups": []},
    ],
)
def test_bad_brainstorm_boards_are_rejected(board: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        SheetContent.model_validate(sheet_with(topic("t_root", None), brainstorm=board))
