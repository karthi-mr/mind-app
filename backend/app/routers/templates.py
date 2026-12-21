"""Templates: the built-in gallery (templates and skeletons) plus the user's own."""

import uuid
from typing import Any

from fastapi import APIRouter, Response
from sqlalchemy import select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map, Template, User
from app.schemas.library import TemplateCreate, TemplateOut, TemplateSheet, TemplateSummary
from app.services import map_ops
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


def _from_row(row: Template) -> TemplateOut:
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
    )


async def _own(session: DbSession, template_id: uuid.UUID, user: User) -> Template:
    row = await session.get(Template, template_id)
    if row is None or row.owner_id != user.id:
        raise ApiError(404, "not_found", "Template not found")
    return row


async def _get(session: DbSession, template_id: uuid.UUID, user: User) -> TemplateOut:
    builtin = builtin_by_id(template_id)
    return _from_builtin(builtin) if builtin else _from_row(await _own(session, template_id, user))


async def template_sheets(
    session: DbSession, template_id: uuid.UUID, user: User
) -> list[dict[str, Any]]:
    """The sheets a new map gets when created from this template."""
    found = await _get(session, template_id, user)
    return [{"title": s.title, "content": s.content} for s in found.sheets]


@router.get("", response_model=list[TemplateSummary])
async def list_templates(user: CurrentUser, session: DbSession) -> list[TemplateOut]:
    rows = await session.scalars(
        select(Template).where(Template.owner_id == user.id).order_by(Template.name)
    )
    return [*(_from_builtin(b) for b in builtins()), *(_from_row(r) for r in rows.all())]


@router.get("/{template_id}", response_model=TemplateOut)
async def get_template(
    template_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> TemplateOut:
    return await _get(session, template_id, user)


@router.post("", response_model=TemplateOut, status_code=201)
async def create_template(
    body: TemplateCreate, user: CurrentUser, session: DbSession
) -> TemplateOut:
    source = await session.get(Map, body.map_id)
    if source is None or source.user_id != user.id:
        raise ApiError(404, "not_found", "Map not found")
    snap = await map_ops.snapshot(session, source.id)
    content = {
        "description": f"Saved from “{source.title}”"[:300],
        "sheets": [{"title": s["title"], "content": s["content"]} for s in snap["sheets"]],
    }
    row = Template(
        owner_id=user.id, name=body.name.strip(), category=body.category.strip(), content=content
    )
    session.add(row)
    await session.commit()
    await session.refresh(row)
    return _from_row(row)


@router.delete("/{template_id}", status_code=204)
async def delete_template(
    template_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> Response:
    if builtin_by_id(template_id):
        raise ApiError(403, "builtin_template", "Built-in templates can't be deleted")
    await session.delete(await _own(session, template_id, user))
    await session.commit()
    return Response(status_code=204)
