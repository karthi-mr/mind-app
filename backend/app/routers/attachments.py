"""Uploads for a map: images and file attachments, stored through the StorageBackend."""

import uuid
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, Response, UploadFile
from sqlalchemy import select

from app.config import get_settings
from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Attachment, User
from app.schemas.attachments import AttachmentOut
from app.services.access import map_access
from app.services.files import IMAGE_MIMES, check_upload, safe_filename
from app.storage import StorageBackend, get_storage

router = APIRouter(tags=["attachments"])

Storage = Annotated[StorageBackend, Depends(get_storage)]

_CHUNK = 1024 * 1024


async def _read_limited(file: UploadFile, limit: int) -> bytes:
    """Read at most `limit` bytes; anything bigger is rejected without buffering it all."""
    parts: list[bytes] = []
    total = 0
    while chunk := await file.read(_CHUNK):
        total += len(chunk)
        if total > limit:
            raise ApiError(
                413, "payload_too_large", f"File is larger than {limit // (1024 * 1024)} MB"
            )
        parts.append(chunk)
    return b"".join(parts)


async def _attachment(
    session: DbSession, attachment_id: uuid.UUID, user: User, *, edit: bool = False
) -> Attachment:
    """An attachment of a map the user can open (or change, with `edit`)."""
    found = await session.get(Attachment, attachment_id)
    if found is None:
        raise ApiError(404, "not_found", "Attachment not found")
    try:
        await map_access(session, found.map_id, user, edit=edit)
    except ApiError as e:
        if e.status == 404:
            raise ApiError(404, "not_found", "Attachment not found") from e
        raise
    return found


@router.post("/maps/{map_id}/attachments", response_model=AttachmentOut, status_code=201)
async def upload_attachment(
    map_id: uuid.UUID, file: UploadFile, user: CurrentUser, session: DbSession, storage: Storage
) -> Attachment:
    # Files belong to the map's owner, whoever uploads them, so they go with the map.
    target, _ = await map_access(session, map_id, user, edit=True)
    data = await _read_limited(file, get_settings().max_upload_mb * 1024 * 1024)
    filename = safe_filename(file.filename or "file")
    checked = check_upload(filename, data)
    if checked.mime is None:
        raise ApiError(415, "unsupported_file", checked.error or "File type not allowed")

    attachment_id = uuid.uuid4()
    key = f"{target.user_id}/{map_id}/{attachment_id}"
    await storage.save(key, data)
    row = Attachment(
        id=attachment_id,
        user_id=target.user_id,
        map_id=map_id,
        filename=filename,
        mime=checked.mime,
        size=len(data),
        storage_key=key,
    )
    session.add(row)
    await session.commit()
    return row


@router.get("/maps/{map_id}/attachments", response_model=list[AttachmentOut])
async def list_attachments(
    map_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> list[Attachment]:
    await map_access(session, map_id, user)
    stmt = select(Attachment).where(Attachment.map_id == map_id).order_by(Attachment.created_at)
    return list((await session.scalars(stmt)).all())


@router.get("/attachments/{attachment_id}")
async def download_attachment(
    attachment_id: uuid.UUID,
    user: CurrentUser,
    session: DbSession,
    storage: Storage,
    download: bool = False,
) -> Response:
    row = await _attachment(session, attachment_id, user)
    try:
        data = await storage.read(row.storage_key)
    except FileNotFoundError as exc:
        raise ApiError(404, "not_found", "Attachment file is missing") from exc
    inline = row.mime in IMAGE_MIMES and not download
    disposition = "inline" if inline else "attachment"
    return Response(
        content=data,
        media_type=row.mime,
        headers={
            "Content-Disposition": f"{disposition}; filename*=UTF-8''{quote(row.filename)}",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "private, max-age=86400, immutable",
        },
    )


@router.delete("/attachments/{attachment_id}", status_code=204)
async def delete_attachment(
    attachment_id: uuid.UUID, user: CurrentUser, session: DbSession, storage: Storage
) -> Response:
    row = await _attachment(session, attachment_id, user, edit=True)
    await session.delete(row)
    await session.commit()
    await storage.delete(row.storage_key)
    return Response(status_code=204)
