"""Templates: the built-in gallery (templates and skeletons) plus the user's own."""

import uuid
from typing import Any

from fastapi import APIRouter, Response
from sqlalchemy import or_, select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Team, TeamMember, Template, User
from app.schemas.library import TemplateCreate, TemplateOut, TemplateSheet, TemplateSummary
from app.services import map_ops
from app.services.access import map_access, team_role
from app.services.builtin_templates import SKELETON_CATEGORY, BuiltIn, builtin_by_id, builtins
from app.services.sheet_migrations import migrate_content

router = APIRouter(prefix="/templates", tags=["templates"])


def _sheets(content: dict[str, Any]) -> list[TemplateSheet]:
    return [
        TemplateSheet(title=s["title"], content=migrate_content(s["content"]))
        for s in content["sheets"]
    ]


def _from_builtin(b: BuiltIn) -> TemplateOut:
    sheets = _sheets(b.content)
    return TemplateOut(
        id=b.id,
        name=b.name,
        category=b.category,
        description=b.description,
        is_builtin=True,
        is_skeleton=b.category == SKELETON_CATEGORY,
        preview=sheets[0].content,
        sheets=sheets,
    )


def _from_row(row: Template, team_name: str | None = None, can_delete: bool = False) -> TemplateOut:
    sheets = _sheets(row.content)
    return TemplateOut(
        id=row.id,
        name=row.name,
        category=row.category,
        description=str(row.content.get("description", "")),
        is_builtin=False,
        is_skeleton=False,
        preview=sheets[0].content,
        sheets=sheets,
        team_id=row.team_id,
        team_name=team_name,
        can_delete=can_delete,
    )


async def _visible(session: DbSession, template_id: uuid.UUID, user: User) -> Template:
    """Your own template, or one shared with a team you're in."""
    row = await session.get(Template, template_id)
    if row is None:
        raise ApiError(404, "not_found", "Template not found")
    if row.owner_id == user.id:
        return row
    if row.team_id is not None and await team_role(session, row.team_id, user.id):
        return row
    raise ApiError(404, "not_found", "Template not found")


async def _can_delete(session: DbSession, row: Template, user: User) -> bool:
    if row.owner_id == user.id:
        return True
    return row.team_id is not None and await team_role(session, row.team_id, user.id) == "owner"


async def _get(session: DbSession, template_id: uuid.UUID, user: User) -> TemplateOut:
    builtin = builtin_by_id(template_id)
    if builtin:
        return _from_builtin(builtin)
    row = await _visible(session, template_id, user)
    team = await session.get(Team, row.team_id) if row.team_id else None
    return _from_row(row, team.name if team else None, await _can_delete(session, row, user))


async def template_sheets(
    session: DbSession, template_id: uuid.UUID, user: User
) -> list[dict[str, Any]]:
    """The sheets a new map gets when created from this template."""
    found = await _get(session, template_id, user)
    return [{"title": s.title, "content": s.content} for s in found.sheets]


@router.get("", response_model=list[TemplateSummary])
async def list_templates(user: CurrentUser, session: DbSession) -> list[TemplateOut]:
    my_teams = {
        tid: role
        for tid, role in (
            await session.execute(
                select(TeamMember.team_id, TeamMember.role).where(TeamMember.user_id == user.id)
            )
        ).all()
    }
    rows = await session.execute(
        select(Template, Team.name)
        .outerjoin(Team, Team.id == Template.team_id)
        .where(or_(Template.owner_id == user.id, Template.team_id.in_(list(my_teams))))
        .order_by(Template.name)
    )
    own = [
        _from_row(
            r,
            team_name,
            r.owner_id == user.id or (r.team_id is not None and my_teams.get(r.team_id) == "owner"),
        )
        for r, team_name in rows.all()
    ]
    return [*(_from_builtin(b) for b in builtins()), *own]


@router.get("/{template_id}", response_model=TemplateOut)
async def get_template(
    template_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> TemplateOut:
    return await _get(session, template_id, user)


@router.post("", response_model=TemplateOut, status_code=201)
async def create_template(
    body: TemplateCreate, user: CurrentUser, session: DbSession
) -> TemplateOut:
    source, _ = await map_access(session, body.map_id, user)
    team: Team | None = None
    if body.team_id is not None:
        team = await session.get(Team, body.team_id)
        if team is None or await team_role(session, team.id, user.id) is None:
            raise ApiError(404, "not_found", "Team not found")
    snap = await map_ops.snapshot(session, source.id)
    content = {
        "description": f"Saved from “{source.title}”"[:300],
        "sheets": [{"title": s["title"], "content": s["content"]} for s in snap["sheets"]],
    }
    row = Template(
        owner_id=user.id,
        name=body.name.strip(),
        category=body.category.strip(),
        content=content,
        team_id=team.id if team else None,
    )
    session.add(row)
    await session.commit()
    await session.refresh(row)
    return _from_row(row, team.name if team else None, True)


@router.delete("/{template_id}", status_code=204)
async def delete_template(
    template_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> Response:
    if builtin_by_id(template_id):
        raise ApiError(403, "builtin_template", "Built-in templates can't be deleted")
    row = await _visible(session, template_id, user)
    if not await _can_delete(session, row, user):
        raise ApiError(403, "forbidden", "Only its creator or the team's owners can delete it")
    await session.delete(row)
    await session.commit()
    return Response(status_code=204)
