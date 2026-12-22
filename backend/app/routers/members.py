"""Sharing a map with other MindForge users for live editing (editor) or viewing (viewer),
and the comments that @mention someone."""

import uuid
from typing import Literal

from fastapi import APIRouter, Response
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, select, text

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map, MapMember, TeamMember, User
from app.services import notify
from app.services.access import CAN_OPEN_SQL, map_access
from app.services.live import rooms

router = APIRouter(tags=["members"])

MemberRole = Literal["editor", "viewer"]


class MemberOut(BaseModel):
    user_id: uuid.UUID
    display_name: str
    email: str
    role: Literal["owner", "editor", "viewer"]
    # Can open the map because it's in a team they belong to (not removable here).
    via_team: bool = False


class MemberIn(BaseModel):
    email: EmailStr
    role: MemberRole = "editor"


class RoleIn(BaseModel):
    role: MemberRole


class MentionOut(BaseModel):
    map_id: uuid.UUID
    map_title: str
    sheet_id: uuid.UUID
    sheet_title: str
    topic_id: str
    topic_title: str
    comment_id: str
    text: str
    author_name: str | None
    created_at: str


async def _members(session: DbSession, map_id: uuid.UUID, owner_id: uuid.UUID) -> list[MemberOut]:
    owner = await session.get(User, owner_id)
    out = (
        [
            MemberOut(
                user_id=owner.id, display_name=owner.display_name, email=owner.email, role="owner"
            )
        ]
        if owner
        else []
    )
    rows = await session.execute(
        select(User, MapMember.role)
        .join(MapMember, MapMember.user_id == User.id)
        .where(MapMember.map_id == map_id)
        .order_by(MapMember.created_at)
    )
    for member, role in rows.all():
        out.append(
            MemberOut(
                user_id=member.id,
                display_name=member.display_name,
                email=member.email,
                role="editor" if role == "editor" else "viewer",
            )
        )
    target = await session.get(Map, map_id)
    if target is not None and target.team_id is not None:
        listed = {m.user_id for m in out}
        team = await session.execute(
            select(User)
            .join(TeamMember, TeamMember.user_id == User.id)
            .where(TeamMember.team_id == target.team_id)
            .order_by(TeamMember.created_at)
        )
        for person in team.scalars().all():
            if person.id in listed:
                continue
            out.append(
                MemberOut(
                    user_id=person.id,
                    display_name=person.display_name,
                    email=person.email,
                    role="editor",
                    via_team=True,
                )
            )
    return out


async def _owner_only(session: DbSession, map_id: uuid.UUID, user: User) -> uuid.UUID:
    found, role = await map_access(session, map_id, user)
    if role != "owner":
        raise ApiError(403, "owner_only", "Only the map's owner can change who it's shared with")
    return found.user_id


@router.get("/maps/{map_id}/members", response_model=list[MemberOut])
async def list_members(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> list[MemberOut]:
    found, _ = await map_access(session, map_id, user)
    return await _members(session, map_id, found.user_id)


@router.post("/maps/{map_id}/members", response_model=list[MemberOut], status_code=201)
async def add_member(
    map_id: uuid.UUID, body: MemberIn, user: CurrentUser, session: DbSession
) -> list[MemberOut]:
    owner_id = await _owner_only(session, map_id, user)
    invitee = await session.scalar(
        select(User).where(func.lower(User.email) == body.email.strip().lower())
    )
    if invitee is None:
        raise ApiError(
            404, "no_account", "No MindForge account uses that email. Ask them to sign up first."
        )
    if invitee.id == owner_id:
        raise ApiError(422, "is_owner", "That's the map's owner")
    if await session.get(MapMember, (map_id, invitee.id)) is not None:
        raise ApiError(409, "already_member", "This map is already shared with them")
    session.add(MapMember(map_id=map_id, user_id=invitee.id, role=body.role))
    found = await session.get(Map, map_id)
    if found is not None:
        session.add(notify.shared(found, invitee.id, user, body.role))
    await session.commit()
    await rooms.broadcast(map_id, {"type": "members"})
    return await _members(session, map_id, owner_id)


@router.patch("/maps/{map_id}/members/{user_id}", response_model=list[MemberOut])
async def change_role(
    map_id: uuid.UUID, user_id: uuid.UUID, body: RoleIn, user: CurrentUser, session: DbSession
) -> list[MemberOut]:
    owner_id = await _owner_only(session, map_id, user)
    member = await session.get(MapMember, (map_id, user_id))
    if member is None:
        raise ApiError(404, "not_found", "They aren't on this map")
    member.role = body.role
    await session.commit()
    # Reconnecting picks up the new role.
    await rooms.kick(map_id, user_id, "Your access to this map changed")
    await rooms.broadcast(map_id, {"type": "members"})
    return await _members(session, map_id, owner_id)


@router.delete("/maps/{map_id}/members/{user_id}", status_code=204)
async def remove_member(
    map_id: uuid.UUID, user_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> Response:
    """The owner removes someone, or a member leaves."""
    if user_id != user.id:
        await _owner_only(session, map_id, user)
    member = await session.get(MapMember, (map_id, user_id))
    if member is None:
        raise ApiError(404, "not_found", "They aren't on this map")
    await session.delete(member)
    await session.commit()
    await rooms.kick(map_id, user_id, "This map is no longer shared with you")
    await rooms.broadcast(map_id, {"type": "members"})
    return Response(status_code=204)


@router.get("/mentions", response_model=list[MentionOut])
async def mentions(user: CurrentUser, session: DbSession) -> list[MentionOut]:
    """Comments that @mention the user, in maps they can open, newest first."""
    stmt = text(
        """
        select m.id as map_id, m.title as map_title, s.id as sheet_id, s.title as sheet_title,
               t.topic_id, coalesce(t.topic ->> 'title', '') as topic_title,
               c.comment ->> 'id' as comment_id, c.comment ->> 'text' as text,
               c.comment ->> 'authorName' as author_name,
               coalesce(c.comment ->> 'createdAt', '') as created_at
        from sheets s
        join maps m on m.id = s.map_id
        cross join lateral jsonb_each(s.content -> 'topics') as t(topic_id, topic)
        cross join lateral jsonb_array_elements(
            case when jsonb_typeof(t.topic -> 'comments') = 'array'
                 then t.topic -> 'comments' else '[]'::jsonb end
        ) as c(comment)
        where m.deleted_at is null
          and """
        + CAN_OPEN_SQL
        + """
          and c.comment -> 'mentions' ? :uid
        order by created_at desc
        limit 100
        """
    )
    rows = await session.execute(stmt, {"user_id": user.id, "uid": str(user.id)})
    return [
        MentionOut(
            map_id=r.map_id,
            map_title=r.map_title,
            sheet_id=r.sheet_id,
            sheet_title=r.sheet_title,
            topic_id=r.topic_id,
            topic_title=r.topic_title or "(untitled topic)",
            comment_id=r.comment_id or "",
            text=(r.text or "")[:500],
            author_name=r.author_name,
            created_at=r.created_at,
        )
        for r in rows
    ]
