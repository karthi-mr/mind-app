"""Creating notifications: a map shared with someone, or a comment that @mentions them."""

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Map, MapMember, Notification, User
from app.schemas.sheet import SheetContent


def shared(target: Map, invitee_id: uuid.UUID, owner: User, role: str) -> Notification:
    access = "edit" if role == "editor" else "view"
    return Notification(
        user_id=invitee_id,
        kind="shared",
        map_id=target.id,
        actor_name=owner.display_name[:120],
        text=f"{target.title} · you can {access}"[:500],
    )


def _mentions_in(content: dict[str, Any]) -> set[tuple[str, str]]:
    """(comment id, mentioned user id) pairs already in a stored sheet."""
    out: set[tuple[str, str]] = set()
    topics = content.get("topics") if isinstance(content, dict) else None
    if not isinstance(topics, dict):
        return out
    for topic in topics.values():
        for c in topic.get("comments") or [] if isinstance(topic, dict) else []:
            if isinstance(c, dict):
                for uid in c.get("mentions") or []:
                    out.add((str(c.get("id")), str(uid)))
    return out


async def new_mentions(
    session: AsyncSession,
    target: Map,
    sheet_id: uuid.UUID,
    before: dict[str, Any],
    after: SheetContent,
    actor: User,
) -> None:
    """Notify people mentioned in comments that weren't in the sheet before this save."""
    seen = _mentions_in(before)
    fresh: list[tuple[str, str, Any]] = []
    for topic_id, topic in after.topics.items():
        for c in topic.comments:
            for uid in c.mentions:
                if (c.id, str(uid)) not in seen and uid != actor.id:
                    fresh.append((topic_id, str(uid), c))
    if not fresh:
        return
    # Only people who can open the map hear about it.
    members = await session.scalars(select(MapMember.user_id).where(MapMember.map_id == target.id))
    allowed = {str(target.user_id), *(str(m) for m in members.all())}
    for topic_id, mentioned, c in fresh:
        if mentioned not in allowed:
            continue
        session.add(
            Notification(
                user_id=uuid.UUID(mentioned),
                kind="mention",
                map_id=target.id,
                sheet_id=sheet_id,
                topic_id=topic_id,
                comment_id=c.id,
                actor_name=(c.author_name or actor.display_name)[:120],
                text=c.text[:500],
            )
        )
