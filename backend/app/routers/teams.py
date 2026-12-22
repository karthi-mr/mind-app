"""Teams: shared workspaces. Every member can open and edit the team's maps; owners manage
who is in the team, rename it and delete it."""

import uuid

from fastapi import APIRouter, Response
from sqlalchemy import func, select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Team, TeamMember, User
from app.schemas.teams import TeamIn, TeamMemberIn, TeamMemberOut, TeamOut, TeamRoleIn
from app.services.access import team_role

router = APIRouter(prefix="/teams", tags=["teams"])

MAX_TEAMS = 50


async def _team(
    session: DbSession, team_id: uuid.UUID, user: User, *, owner: bool = False
) -> tuple[Team, str]:
    """The team and the user's role in it; 404 when they aren't in it."""
    team = await session.get(Team, team_id)
    role = await team_role(session, team_id, user.id) if team else None
    if team is None or role is None:
        raise ApiError(404, "not_found", "Team not found")
    if owner and role != "owner":
        raise ApiError(403, "team_owner_only", "Only the team's owners can do that")
    return team, role


async def _out(session: DbSession, team: Team, role: str) -> TeamOut:
    count = await session.scalar(
        select(func.count()).select_from(TeamMember).where(TeamMember.team_id == team.id)
    )
    return TeamOut(
        id=team.id,
        name=team.name,
        role="owner" if role == "owner" else "member",
        member_count=count or 0,
        created_at=team.created_at,
    )


async def _members(session: DbSession, team_id: uuid.UUID) -> list[TeamMemberOut]:
    rows = await session.execute(
        select(User, TeamMember.role)
        .join(TeamMember, TeamMember.user_id == User.id)
        .where(TeamMember.team_id == team_id)
        .order_by(TeamMember.role.desc(), TeamMember.created_at)
    )
    return [
        TeamMemberOut(
            user_id=u.id,
            display_name=u.display_name,
            email=u.email,
            role="owner" if role == "owner" else "member",
        )
        for u, role in rows.all()
    ]


async def _owner_count(session: DbSession, team_id: uuid.UUID) -> int:
    count = await session.scalar(
        select(func.count())
        .select_from(TeamMember)
        .where(TeamMember.team_id == team_id, TeamMember.role == "owner")
    )
    return count or 0


@router.get("", response_model=list[TeamOut])
async def list_teams(user: CurrentUser, session: DbSession) -> list[TeamOut]:
    rows = await session.execute(
        select(Team, TeamMember.role)
        .join(TeamMember, TeamMember.team_id == Team.id)
        .where(TeamMember.user_id == user.id)
        .order_by(func.lower(Team.name), Team.id)
    )
    return [await _out(session, team, role) for team, role in rows.all()]


@router.post("", response_model=TeamOut, status_code=201)
async def create_team(body: TeamIn, user: CurrentUser, session: DbSession) -> TeamOut:
    count = await session.scalar(
        select(func.count()).select_from(TeamMember).where(TeamMember.user_id == user.id)
    )
    if (count or 0) >= MAX_TEAMS:
        raise ApiError(422, "too_many_teams", f"You can be in at most {MAX_TEAMS} teams")
    team = Team(name=body.name.strip(), created_by=user.id)
    session.add(team)
    await session.flush()
    session.add(TeamMember(team_id=team.id, user_id=user.id, role="owner"))
    await session.commit()
    await session.refresh(team)
    return await _out(session, team, "owner")


@router.get("/{team_id}", response_model=TeamOut)
async def get_team(team_id: uuid.UUID, user: CurrentUser, session: DbSession) -> TeamOut:
    team, role = await _team(session, team_id, user)
    return await _out(session, team, role)


@router.patch("/{team_id}", response_model=TeamOut)
async def rename_team(
    team_id: uuid.UUID, body: TeamIn, user: CurrentUser, session: DbSession
) -> TeamOut:
    team, role = await _team(session, team_id, user, owner=True)
    team.name = body.name.strip()
    await session.commit()
    await session.refresh(team)
    return await _out(session, team, role)


@router.delete("/{team_id}", status_code=204)
async def delete_team(team_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Response:
    """The team's maps go back to the people who made them; its folders are removed."""
    team, _ = await _team(session, team_id, user, owner=True)
    await session.delete(team)
    await session.commit()
    return Response(status_code=204)


@router.get("/{team_id}/members", response_model=list[TeamMemberOut])
async def list_team_members(
    team_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> list[TeamMemberOut]:
    await _team(session, team_id, user)
    return await _members(session, team_id)


@router.post("/{team_id}/members", response_model=list[TeamMemberOut], status_code=201)
async def add_team_member(
    team_id: uuid.UUID, body: TeamMemberIn, user: CurrentUser, session: DbSession
) -> list[TeamMemberOut]:
    await _team(session, team_id, user, owner=True)
    invitee = await session.scalar(
        select(User).where(func.lower(User.email) == body.email.strip().lower())
    )
    if invitee is None:
        raise ApiError(
            404, "no_account", "No MindForge account uses that email. Ask them to sign up first."
        )
    if await session.get(TeamMember, (team_id, invitee.id)) is not None:
        raise ApiError(409, "already_member", "They're already in this team")
    session.add(TeamMember(team_id=team_id, user_id=invitee.id, role=body.role))
    await session.commit()
    return await _members(session, team_id)


@router.patch("/{team_id}/members/{user_id}", response_model=list[TeamMemberOut])
async def change_team_role(
    team_id: uuid.UUID, user_id: uuid.UUID, body: TeamRoleIn, user: CurrentUser, session: DbSession
) -> list[TeamMemberOut]:
    await _team(session, team_id, user, owner=True)
    member = await session.get(TeamMember, (team_id, user_id))
    if member is None:
        raise ApiError(404, "not_found", "They aren't in this team")
    if member.role == "owner" and body.role != "owner" and await _owner_count(session, team_id) < 2:
        raise ApiError(409, "last_owner", "A team needs at least one owner")
    member.role = body.role
    await session.commit()
    return await _members(session, team_id)


@router.delete("/{team_id}/members/{user_id}", status_code=204)
async def remove_team_member(
    team_id: uuid.UUID, user_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> Response:
    """Owners remove anyone; anyone can leave. The last owner can't leave a team with others in
    it (make someone else an owner first, or delete the team)."""
    _, role = await _team(session, team_id, user)
    if user_id != user.id and role != "owner":
        raise ApiError(403, "team_owner_only", "Only the team's owners can do that")
    member = await session.get(TeamMember, (team_id, user_id))
    if member is None:
        raise ApiError(404, "not_found", "They aren't in this team")
    if member.role == "owner" and await _owner_count(session, team_id) < 2:
        raise ApiError(
            409, "last_owner", "Make someone else an owner first, or delete the team instead"
        )
    await session.delete(member)
    await session.commit()
    return Response(status_code=204)
