"""Version history: automatic snapshots (on save, at most every 10 minutes) and manual ones."""

import uuid

from fastapi import APIRouter
from sqlalchemy import select

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Map, MapVersion, User
from app.routers.maps import owned
from app.schemas.library import (
    RestoreResult,
    VersionCreate,
    VersionOut,
    VersionSheet,
    VersionSummary,
)
from app.services import map_ops
from app.services.sheet_migrations import migrate_content

router = APIRouter(tags=["versions"])


async def _owned_version(
    session: DbSession, version_id: uuid.UUID, user: User
) -> tuple[MapVersion, Map]:
    version = await session.get(MapVersion, version_id)
    if version is None:
        raise ApiError(404, "not_found", "Version not found")
    parent = await session.get(Map, version.map_id)
    if parent is None or parent.user_id != user.id:
        raise ApiError(404, "not_found", "Version not found")
    return version, parent


@router.get("/maps/{map_id}/versions", response_model=list[VersionSummary])
async def list_versions(
    map_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> list[MapVersion]:
    await owned(session, map_id, user)
    stmt = (
        select(MapVersion)
        .where(MapVersion.map_id == map_id)
        .order_by(MapVersion.created_at.desc(), MapVersion.id)
    )
    return list((await session.scalars(stmt)).all())


@router.post("/maps/{map_id}/versions", response_model=VersionSummary, status_code=201)
async def create_version(
    map_id: uuid.UUID, body: VersionCreate, user: CurrentUser, session: DbSession
) -> MapVersion:
    target = await owned(session, map_id, user)
    label = body.label.strip() if body.label and body.label.strip() else None
    version = await map_ops.add_version(session, target, label, is_auto=False)
    await session.commit()
    await session.refresh(version)
    return version


@router.get("/versions/{version_id}", response_model=VersionOut)
async def get_version(version_id: uuid.UUID, user: CurrentUser, session: DbSession) -> VersionOut:
    version, _ = await _owned_version(session, version_id, user)
    return VersionOut(
        id=version.id,
        map_id=version.map_id,
        created_at=version.created_at,
        label=version.label,
        is_auto=version.is_auto,
        sheets=[
            VersionSheet(
                id=s["id"],
                title=s["title"],
                position=s["position"],
                content=migrate_content(s["content"]),
            )
            for s in sorted(version.snapshot["sheets"], key=lambda s: int(s["position"]))
        ],
    )


@router.post("/versions/{version_id}/restore", response_model=RestoreResult)
async def restore_version(
    version_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> RestoreResult:
    version, _ = await _owned_version(session, version_id, user)
    target = await session.scalar(select(Map).where(Map.id == version.map_id).with_for_update())
    assert target is not None
    # Keep what's being replaced, so a restore can itself be undone.
    await map_ops.add_version(session, target, "Before restore", is_auto=False)
    await map_ops.replace_sheets(session, target, version.snapshot["sheets"])
    target.revision += 1
    target.updated_at = map_ops.now()
    await session.commit()
    return RestoreResult(revision=target.revision)
