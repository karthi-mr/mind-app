"""Import a file as a new map, export a whole map as text, and store map thumbnails."""

import uuid
from typing import Annotated, Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, Form, Query, Response, UploadFile
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app.config import get_settings
from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.exporters.outline import EXPORTERS
from app.exporters.slides import to_mermaid, to_pptx
from app.exporters.word import to_docx
from app.importers.common import ImportResult, UnreadableFileError
from app.importers.freemind import parse_freemind
from app.importers.markdown import parse_markdown
from app.importers.native import parse_native
from app.importers.opml import parse_opml
from app.importers.text import parse_text
from app.importers.xmind import parse_xmind
from app.models import Attachment, Folder
from app.routers.attachments import _read_limited
from app.routers.sheets import owned_map
from app.schemas.io import ImportOut
from app.schemas.maps import MapOut
from app.services import map_ops
from app.services.access import map_access, team_role
from app.services.files import safe_filename
from app.storage import StorageBackend, get_storage

router = APIRouter(tags=["import-export"])

Storage = Annotated[StorageBackend, Depends(get_storage)]

IMPORT_EXTENSIONS = ("xmind", "md", "markdown", "opml", "txt", "json", "mm")
MAX_THUMBNAIL_BYTES = 1024 * 1024
_PNG = b"\x89PNG\r\n\x1a\n"


def _text(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("latin-1")


def parse_file(filename: str, data: bytes) -> ImportResult:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in IMPORT_EXTENSIONS:
        raise UnreadableFileError(
            "Choose a .xmind, .mm, .md, .opml, .txt or .json file (this one isn't a supported type)"
        )
    if ext == "xmind":
        return parse_xmind(data, filename)
    if ext == "opml":
        return parse_opml(data, filename)
    if ext == "mm":
        return parse_freemind(data, filename)
    if ext == "json":
        return parse_native(_text(data), filename)
    if ext in ("md", "markdown"):
        return parse_markdown(_text(data), filename)
    return parse_text(_text(data), filename)


@router.post("/import", response_model=ImportOut, status_code=201)
async def import_map(
    file: UploadFile,
    user: CurrentUser,
    session: DbSession,
    folder_id: Annotated[uuid.UUID | None, Form()] = None,
    team_id: Annotated[uuid.UUID | None, Form()] = None,
) -> ImportOut:
    if team_id is not None and await team_role(session, team_id, user.id) is None:
        raise ApiError(404, "not_found", "Team not found")
    if folder_id is not None:
        folder = await session.get(Folder, folder_id)
        if (
            folder is None
            or folder.team_id != team_id
            or (team_id is None and folder.user_id != user.id)
        ):
            raise ApiError(404, "not_found", "Folder not found")
    data = await _read_limited(file, get_settings().max_upload_mb * 1024 * 1024)
    filename = safe_filename(file.filename or "map")
    try:
        result = parse_file(filename, data)
    except UnreadableFileError as e:
        raise ApiError(422, "import_failed", str(e)) from e
    title = result.title.strip()[:200] or "Imported map"
    created = await map_ops.new_map(session, user.id, title, folder_id, result.sheets)
    created.team_id = team_id
    await session.commit()
    await session.refresh(created)
    return ImportOut(map=MapOut.model_validate(created), skipped=result.skipped)


ExportFormat = Literal["markdown", "opml", "text", "json", "pptx", "mermaid", "docx"]

PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
# Pictures beyond this much in one document are left out.
MAX_DOCX_IMAGE_BYTES = 100 * 1024 * 1024


async def _topic_images(
    session: DbSession, storage: StorageBackend, map_id: uuid.UUID, sheets: list[dict[str, Any]]
) -> dict[str, bytes]:
    """The uploaded pictures this map's topics show, by attachment id."""
    wanted = {
        uuid.UUID(topic["image"]["attachmentId"])
        for sheet in sheets
        for topic in sheet["content"]["topics"].values()
        if (topic.get("image") or {}).get("attachmentId")
    }
    if not wanted:
        return {}
    rows = await session.scalars(
        select(Attachment).where(Attachment.map_id == map_id, Attachment.id.in_(wanted))
    )
    out: dict[str, bytes] = {}
    total = 0
    for row in rows.all():
        total += row.size
        if total > MAX_DOCX_IMAGE_BYTES:
            break
        try:
            out[str(row.id)] = await storage.read(row.storage_key)
        except FileNotFoundError:
            continue
    return out


@router.get("/maps/{map_id}/export")
async def export_map(
    map_id: uuid.UUID,
    user: CurrentUser,
    session: DbSession,
    storage: Storage,
    format: Annotated[ExportFormat, Query()],
) -> Response:
    found, _ = await map_access(session, map_id, user)
    sheets = [
        {"title": s.title, "content": s.content} for s in await map_ops.sheets_of(session, map_id)
    ]
    base = safe_filename(found.title or "map")
    if format == "pptx":
        data, filename, media = to_pptx(found.title, sheets), f"{base}.pptx", PPTX_MIME
    elif format == "docx":
        images = await _topic_images(session, storage, map_id, sheets)
        data = await run_in_threadpool(to_docx, found.title, sheets, images)
        filename, media = f"{base}.docx", DOCX_MIME
    elif format == "mermaid":
        data = to_mermaid(found.title, sheets).encode("utf-8")
        filename, media = f"{base}.mermaid.md", "text/markdown; charset=utf-8"
    else:
        render, ext, mime = EXPORTERS[format]
        data = render(found.title, sheets).encode("utf-8")
        filename, media = f"{base}.{ext}", f"{mime}; charset=utf-8"
    return Response(
        data,
        media_type=media,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


def thumbnail_key(user_id: uuid.UUID, map_id: uuid.UUID) -> str:
    return f"{user_id}/{map_id}/thumbnail.png"


@router.put("/maps/{map_id}/thumbnail", status_code=204)
async def put_thumbnail(
    map_id: uuid.UUID, file: UploadFile, user: CurrentUser, session: DbSession, storage: Storage
) -> Response:
    found = await owned_map(session, map_id, user)
    data = await _read_limited(file, MAX_THUMBNAIL_BYTES)
    if not data.startswith(_PNG):
        raise ApiError(415, "unsupported_file", "A thumbnail must be a PNG image")
    key = thumbnail_key(user.id, map_id)
    await storage.save(key, data)
    if found.thumbnail_path != key:
        found.thumbnail_path = key
        await session.commit()
    return Response(status_code=204)


@router.get("/maps/{map_id}/thumbnail")
async def get_thumbnail(
    map_id: uuid.UUID, user: CurrentUser, session: DbSession, storage: Storage
) -> Response:
    found, _ = await map_access(session, map_id, user)
    if not found.thumbnail_path:
        raise ApiError(404, "not_found", "This map has no thumbnail yet")
    try:
        data = await storage.read(found.thumbnail_path)
    except FileNotFoundError as e:
        raise ApiError(404, "not_found", "This map has no thumbnail yet") from e
    return Response(
        data,
        media_type="image/png",
        headers={"Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff"},
    )
