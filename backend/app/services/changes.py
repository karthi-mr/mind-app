"""Change history: who changed what on a sheet, and undoing one change.

Every save is compared with the sheet as it was: each topic that was added, removed or edited
is kept with its before and after, and so is each other part of the sheet that changed (theme,
relationships, ...). One person's saves to a sheet within MERGE_WINDOW of each other are merged
into one change, so a typing session reads as one entry.

Undoing a change puts back what it did, but only where nobody has changed the same thing since:
a topic it added is removed (its later children move up a level), a topic it removed comes back,
and each field it edited returns to its old value if it still has the new one. A repair pass
then makes the tree whole again, and the result is checked like any other save.
"""

import copy
import uuid
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Map, MapChange, User

MERGE_WINDOW = timedelta(minutes=5)
KEEP_PER_MAP = 300

Diff = dict[str, Any]

# Parts of a sheet other than its topics, as people would name them.
_FIELD_NAMES = {
    "theme": "Changed the theme",
    "structure": "Changed the structure",
    "relationships": "Changed relationships",
    "boundaries": "Changed boundaries",
    "summaries": "Changed summaries",
    "callouts": "Changed callouts",
    "pitch": "Changed the presentation",
    "brainstorm": "Changed brainstorm ideas",
    "fields": "Changed custom fields",
}
_TOPIC_FIELD_NAMES = {
    "notes": "notes",
    "task": "task",
    "fields": "field values",
    "labels": "labels",
    "markers": "markers",
    "style": "style",
    "image": "image",
    "hyperlink": "link",
    "attachments": "attachments",
    "equation": "equation",
    "comments": "comments",
    "collapsed": "collapsed",
    "position": "position",
}


def diff_content(before: dict[str, Any], after: dict[str, Any]) -> Diff:
    """Topic-level and field-level differences; {} when nothing changed."""
    topics_before = before.get("topics") or {}
    topics_after = after.get("topics") or {}
    topics = {
        tid: {"before": topics_before.get(tid), "after": topics_after.get(tid)}
        for tid in {*topics_before, *topics_after}
        if topics_before.get(tid) != topics_after.get(tid)
    }
    fields = {
        key: {"before": before.get(key), "after": after.get(key)}
        for key in {*before, *after} - {"topics", "schemaVersion"}
        if before.get(key) != after.get(key)
    }
    # Copies: the history must not change when the sheet it came from does.
    return copy.deepcopy({"topics": topics, "fields": fields}) if topics or fields else {}


def merge_diffs(older: Diff, newer: Diff) -> Diff:
    """One diff covering both: the earliest before and the latest after of each thing."""
    out: Diff = {}
    for part in ("topics", "fields"):
        a, b = older.get(part, {}), newer.get(part, {})
        merged = {}
        for key in {*a, *b}:
            first = a.get(key) or b[key]
            last = b.get(key) or a[key]
            if first["before"] != last["after"]:
                merged[key] = {"before": first["before"], "after": last["after"]}
        out[part] = merged
    return out if out["topics"] or out["fields"] else {}


def _title(topic: dict[str, Any] | None) -> str:
    text = " ".join(str((topic or {}).get("title") or "").split())
    return f"“{text[:60]}”" if text else "an untitled topic"


def describe(diff: Diff, limit: int = 6) -> tuple[list[str], dict[str, int]]:
    """Short sentences for the history list, and counts of added / removed / edited topics."""
    added: list[str] = []
    removed: list[str] = []
    edited: list[str] = []
    for change in diff.get("topics", {}).values():
        before, after = change["before"], change["after"]
        if before is None:
            added.append(f"Added {_title(after)}")
        elif after is None:
            removed.append(f"Removed {_title(before)}")
        else:
            keys = {k for k in {*before, *after} if before.get(k) != after.get(k)}
            what: list[str] = []
            if "title" in keys:
                what.append(f"Renamed {_title(before)} to {_title(after)}")
            if "parentId" in keys:
                what.append(f"Moved {_title(after)}")
            named = sorted({_TOPIC_FIELD_NAMES[k] for k in keys if k in _TOPIC_FIELD_NAMES})
            if named:
                what.append(f"Edited {_title(after)} ({', '.join(named)})")
            if not what and keys == {"children"}:
                # A child added, removed or moved: that change is listed on its own. A pure
                # reorder isn't, so say so.
                if sorted(before.get("children", [])) == sorted(after.get("children", [])):
                    what.append(f"Reordered topics under {_title(after)}")
            elif not what:
                what.append(f"Edited {_title(after)}")
            edited.extend(what)
    others = [_FIELD_NAMES[k] for k in sorted(diff.get("fields", {})) if k in _FIELD_NAMES]
    items = [*added, *removed, *edited, *others]
    if len(items) > limit:
        items = [*items[: limit - 1], f"and {len(items) - limit + 1} more changes"]
    counts = {"added": len(added), "removed": len(removed), "edited": len(edited)}
    return items, counts


async def record(
    session: AsyncSession,
    target: Map,
    sheet_id: uuid.UUID,
    user: User,
    before: dict[str, Any],
    after: dict[str, Any],
    now: datetime,
    *,
    undo_of: uuid.UUID | None = None,
) -> None:
    """Add this save to the history, merging it into the person's last change when recent."""
    diff = diff_content(before, after)
    if not diff:
        return
    if undo_of is None:
        latest = await session.scalar(
            select(MapChange)
            .where(MapChange.sheet_id == sheet_id)
            .order_by(MapChange.updated_at.desc())
            .limit(1)
        )
        if (
            latest is not None
            and latest.user_id == user.id
            and latest.undo_of is None
            and latest.undone_at is None
            and now - latest.updated_at < MERGE_WINDOW
        ):
            merged = merge_diffs(latest.diff, diff)
            if merged:
                latest.diff = merged  # a new object, so the JSONB column is saved
                latest.updated_at = now
            else:
                await session.delete(latest)  # the edits cancelled out
            return
    session.add(
        MapChange(
            map_id=target.id,
            sheet_id=sheet_id,
            user_id=user.id,
            user_name=user.display_name[:120],
            created_at=now,
            updated_at=now,
            diff=diff,
            undo_of=undo_of,
        )
    )
    await session.flush()
    keep = (
        select(MapChange.id)
        .where(MapChange.map_id == target.id)
        .order_by(MapChange.updated_at.desc())
        .limit(KEEP_PER_MAP)
    )
    await session.execute(
        delete(MapChange).where(MapChange.map_id == target.id, MapChange.id.not_in(keep))
    )


def undo(content: dict[str, Any], diff: Diff) -> tuple[dict[str, Any], int]:
    """The sheet with the change undone, and how many parts were skipped because they've
    been changed again since."""
    content = copy.deepcopy(content)
    topics: dict[str, Any] = content.setdefault("topics", {})
    root = content.get("rootTopicId")
    skipped = 0

    for key, change in diff.get("fields", {}).items():
        if key in ("rootTopicId", "schemaVersion"):
            continue
        if content.get(key) == change["after"]:
            if change["before"] is None:
                content.pop(key, None)
            else:
                content[key] = copy.deepcopy(change["before"])
        elif key != "floatingTopicIds":  # repaired below either way
            skipped += 1

    doomed: list[str] = []
    for tid, change in diff.get("topics", {}).items():
        before, after = change["before"], change["after"]
        current = topics.get(tid)
        if before is None:
            if current is not None and tid != root:
                doomed.append(tid)
        elif after is None:
            if current is None:
                topics[tid] = copy.deepcopy(before)
            else:
                skipped += 1
        elif current is None:
            skipped += 1
        else:
            for k in {*before, *after} - {"children", "id"}:
                if before.get(k) == after.get(k):
                    continue
                if current.get(k) == after.get(k):
                    if k in before:
                        current[k] = copy.deepcopy(before[k])
                    else:
                        current.pop(k, None)
                else:
                    skipped += 1
            if before.get("children") != after.get("children") and current.get(
                "children"
            ) == after.get("children"):
                current["children"] = list(before.get("children") or [])

    # Remove what the change added; anything added under it later moves up a level.
    dead = set(doomed)
    for tid in doomed:
        parent = topics[tid].get("parentId")
        while parent in dead:
            parent = topics[parent].get("parentId")
        for child in topics[tid].get("children") or []:
            if child in topics and child not in dead:
                topics[child]["parentId"] = parent if parent is not None else root
    for tid in doomed:
        topics.pop(tid, None)

    repair(content)
    return content, skipped


def _subtree(topics: dict[str, Any], start: str) -> list[str]:
    out, stack = [], [start]
    while stack:
        tid = stack.pop()
        if tid in topics and tid not in out:
            out.append(tid)
            stack.extend(topics[tid].get("children") or [])
    return out


def repair(content: dict[str, Any]) -> None:
    """Make the topic tree whole: parents and children agree, nothing is lost or twice in the
    tree, and decorations only point at topics that exist."""
    topics: dict[str, Any] = content["topics"]
    root = content["rootTopicId"]

    summaries = [
        s
        for s in content.get("summaries") or []
        if s.get("topicId") in topics and s.get("parentId") in topics
    ]
    callouts = [
        c
        for c in content.get("callouts") or []
        if c.get("topicId") in topics and c.get("calloutTopicId") in topics
    ]
    kept = {s["topicId"] for s in summaries} | {c["calloutTopicId"] for c in callouts}
    old = {s.get("topicId") for s in content.get("summaries") or []} | {
        c.get("calloutTopicId") for c in content.get("callouts") or []
    }
    # A summary or callout topic whose summary or callout is gone goes with it.
    for tid in old - kept:
        if tid in topics:
            for gone in _subtree(topics, tid):
                topics.pop(gone, None)
    content["summaries"] = summaries
    content["callouts"] = callouts

    floating = [
        tid
        for tid in dict.fromkeys(content.get("floatingTopicIds") or [])
        if tid in topics and tid != root and tid not in kept
    ]
    for tid, topic in topics.items():
        parent = topic.get("parentId")
        if tid == root:
            topic["parentId"] = None
        elif parent is not None and parent not in topics:
            topic["parentId"] = root
        elif parent is None and tid not in kept and tid not in floating:
            floating.append(tid)
    for tid in floating:
        topics[tid]["parentId"] = None

    def rebuild() -> None:
        by_parent: dict[str, list[str]] = {}
        for tid, topic in topics.items():
            if topic.get("parentId") is not None:
                by_parent.setdefault(topic["parentId"], []).append(tid)
        for tid, topic in topics.items():
            mine = by_parent.get(tid, [])
            listed = [c for c in dict.fromkeys(topic.get("children") or []) if c in mine]
            topic["children"] = listed + [c for c in mine if c not in listed]

    rebuild()
    # A topic moved under its own descendant makes a loop nothing can reach: hang it off the
    # central topic instead.
    starts = [root, *floating, *kept]
    while True:
        reachable: set[str] = set()
        for start in starts:
            reachable.update(_subtree(topics, start))
        lost = [tid for tid in topics if tid not in reachable]
        if not lost:
            break
        topics[lost[0]]["parentId"] = root
        rebuild()
    content["floatingTopicIds"] = floating

    def ranged(groups: list[dict[str, Any]]) -> list[dict[str, Any]]:
        out = []
        for g in groups:
            parent = topics.get(str(g.get("parentId")))
            n = len(parent["children"]) if parent else 0
            if not n:
                continue
            first, last = g.get("range") or [0, 0]
            last = max(0, min(int(last), n - 1))
            first = max(0, min(int(first), last))
            out.append({**g, "range": [first, last]})
        return out

    content["boundaries"] = ranged(content.get("boundaries") or [])
    content["summaries"] = ranged(summaries)
    # A summary over no topics is dropped, and its summary topic with it.
    still = {g.get("id") for g in content["summaries"]}
    for summary in summaries:
        if summary.get("id") not in still and summary["topicId"] in topics:
            for gone in _subtree(topics, summary["topicId"]):
                topics.pop(gone, None)

    content["relationships"] = [
        r
        for r in content.get("relationships") or []
        if r.get("from") in topics and r.get("to") in topics
    ]
    pitch = content.get("pitch")
    if isinstance(pitch, dict):
        pitch["slides"] = [s for s in pitch.get("slides") or [] if s.get("topicId") in topics]
