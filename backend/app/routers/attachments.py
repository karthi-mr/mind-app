"""Uploads for a map: images and file attachments, stored through the StorageBackend."""

import re
import uuid
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Response, UploadFile
from sqlalchemy import select

from app.config import get_settings
from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Attachment, User
from app.schemas.attachments import AttachmentOut
from app.services.access import map_access
from app.services.attachment_index import index_attachment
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
    map_id: uuid.UUID,
    file: UploadFile,
    user: CurrentUser,
    session: DbSession,
    storage: Storage,
    background: BackgroundTasks,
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
    background.add_task(index_attachment, attachment_id, storage)
    return row


@router.get("/maps/{map_id}/attachments", response_model=list[AttachmentOut])
async def list_attachments(
    map_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> list[Attachment]:
    await map_access(session, map_id, user)
    stmt = select(Attachment).where(Attachment.map_id == map_id).order_by(Attachment.created_at)
    return list((await session.scalars(stmt)).all())


def _byte_range(header: str | None, size: int) -> tuple[int, int] | None:
    """First and last byte of a single "bytes=a-b" range; None to send the whole file."""
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", (header or "").strip())
    if match is None or size == 0 or not (match[1] or match[2]):
        return None
    if match[1]:
        first = int(match[1])
        last = min(int(match[2]), size - 1) if match[2] else size - 1
    else:
        first, last = max(0, size - int(match[2])), size - 1
    if first > last:
        raise ApiError(416, "bad_range", "That part of the file doesn't exist")
    return first, last


@router.get("/attachments/{attachment_id}")
async def download_attachment(
    attachment_id: uuid.UUID,
    user: CurrentUser,
    session: DbSession,
    storage: Storage,
    download: bool = False,
    range_header: Annotated[str | None, Header(alias="Range", max_length=100)] = None,
) -> Response:
    row = await _attachment(session, attachment_id, user)
    try:
        data = await storage.read(row.storage_key)
    except FileNotFoundError as exc:
        raise ApiError(404, "not_found", "Attachment file is missing") from exc
    inline = row.mime in IMAGE_MIMES and not download
    disposition = "inline" if inline else "attachment"
    # Safari plays sound only from a server that can send part of a file.
    part = _byte_range(range_header, len(data))
    extra = {"Accept-Ranges": "bytes"}
    if part is not None:
        extra["Content-Range"] = f"bytes {part[0]}-{part[1]}/{len(data)}"
        data = data[part[0] : part[1] + 1]
    return Response(
        content=data,
        status_code=200 if part is None else 206,
        media_type=row.mime,
        headers={
            "Content-Disposition": f"{disposition}; filename*=UTF-8''{quote(row.filename)}",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "private, max-age=86400, immutable",
            **extra,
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
