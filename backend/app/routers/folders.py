"""Folders: a tree per user. Deleting one moves its maps and subfolders up a level."""

import uuid

from fastapi import APIRouter, Response
from sqlalchemy import select, update

from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Folder, Map, User
from app.schemas.folders import FolderCreate, FolderOut, FolderUpdate

router = APIRouter(prefix="/folders", tags=["folders"])


async def _owned(session: DbSession, folder_id: uuid.UUID, user: User) -> Folder:
    folder = await session.get(Folder, folder_id)
    if folder is None or folder.user_id != user.id:
        raise ApiError(404, "not_found", "Folder not found")
    return folder


async def _check_parent(
    session: DbSession, parent_id: uuid.UUID | None, user: User, moving: uuid.UUID | None = None
) -> None:
    """The parent must be the user's, and not the folder itself or one of its subfolders."""
    current = parent_id
    while current is not None:
        if current == moving:
            raise ApiError(422, "folder_cycle", "A folder can't go inside itself")
        current = (await _owned(session, current, user)).parent_id


@router.get("", response_model=list[FolderOut])
async def list_folders(user: CurrentUser, session: DbSession) -> list[Folder]:
    stmt = select(Folder).where(Folder.user_id == user.id).order_by(Folder.name)
    return list((await session.scalars(stmt)).all())


@router.post("", response_model=FolderOut, status_code=201)
async def create_folder(body: FolderCreate, user: CurrentUser, session: DbSession) -> Folder:
    await _check_parent(session, body.parent_id, user)
    folder = Folder(user_id=user.id, name=body.name.strip(), parent_id=body.parent_id)
    session.add(folder)
    await session.commit()
    await session.refresh(folder)
    return folder


@router.patch("/{folder_id}", response_model=FolderOut)
async def update_folder(
    folder_id: uuid.UUID, body: FolderUpdate, user: CurrentUser, session: DbSession
) -> Folder:
    folder = await _owned(session, folder_id, user)
    if body.name is not None:
        folder.name = body.name.strip()
    if "parent_id" in body.model_fields_set:
        await _check_parent(session, body.parent_id, user, moving=folder.id)
        folder.parent_id = body.parent_id
    await session.commit()
    await session.refresh(folder)
    return folder


@router.delete("/{folder_id}", status_code=204)
async def delete_folder(folder_id: uuid.UUID, user: CurrentUser, session: DbSession) -> Response:
    folder = await _owned(session, folder_id, user)
    await session.execute(
        update(Map).where(Map.folder_id == folder.id).values(folder_id=folder.parent_id)
    )
    await session.execute(
        update(Folder).where(Folder.parent_id == folder.id).values(parent_id=folder.parent_id)
    )
    await session.delete(folder)
    await session.commit()
    return Response(status_code=204)
