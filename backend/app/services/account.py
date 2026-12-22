"""Account-wide operations: exporting everything, deleting the account, resetting a password."""

import io
import json
import zipfile
from collections import Counter
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.exporters.outline import to_json
from app.models import Attachment, Map, User
from app.services import map_ops
from app.services.files import safe_filename
from app.services.security import hash_password
from app.storage import StorageBackend


def _unique(stem: str, ext: str, used: Counter[str]) -> str:
    """`stem + ext`, or `stem (2) + ext` and so on when the name is already used."""
    used[stem + ext] += 1
    n = used[stem + ext]
    return f"{stem}{ext}" if n == 1 else f"{stem} ({n}){ext}"


async def export_zip(session: AsyncSession, storage: StorageBackend, user: User) -> bytes:
    maps = (
        await session.scalars(select(Map).where(Map.user_id == user.id).order_by(Map.created_at))
    ).all()
    buffer = io.BytesIO()
    used: Counter[str] = Counter()
    index: list[dict[str, Any]] = []
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for m in maps:
            folder = "Trash/" if m.deleted_at else "Archived/" if m.archived_at else ""
            base = safe_filename(m.title or "Untitled map")
            path = _unique(f"maps/{folder}{base}", ".mindforge.json", used)
            sheets = [
                {"title": s.title, "content": s.content}
                for s in await map_ops.sheets_of(session, m.id)
            ]
            zf.writestr(path, to_json(m.title, sheets))
            files = []
            attachments = (
                await session.scalars(select(Attachment).where(Attachment.map_id == m.id))
            ).all()
            for att in attachments:
                try:
                    data = await storage.read(att.storage_key)
                except (FileNotFoundError, ValueError):
                    continue
                name = safe_filename(att.filename)
                stem, dot, ext = name.rpartition(".")
                file_path = (
                    _unique(f"files/{base}/{stem}", f".{ext}", used)
                    if dot and stem
                    else _unique(f"files/{base}/{name}", "", used)
                )
                zf.writestr(file_path, data)
                files.append({"id": str(att.id), "path": file_path})
            index.append({"title": m.title, "path": path, "files": files})
        zf.writestr(
            "README.txt",
            "Your MindForge export.\n\n"
            "maps/   one MindForge JSON file per map (archived and trashed maps in subfolders).\n"
            "        Import any of them back from the dashboard's Import button.\n"
            "files/  the images and attachments of each map.\n"
            "index.json lists every map with the files that belong to it.\n",
        )
        zf.writestr(
            "index.json",
            json.dumps({"account": user.email, "maps": index}, ensure_ascii=False, indent=2),
        )
    return buffer.getvalue()


async def delete_account(session: AsyncSession, storage: StorageBackend, user: User) -> None:
    """Rows first (everything cascades from the user), files after."""
    map_ids = select(Map.id).where(Map.user_id == user.id)
    keys = list(
        (
            await session.scalars(
                select(Attachment.storage_key).where(Attachment.map_id.in_(map_ids))
            )
        ).all()
    )
    keys += [
        k
        for k in (
            await session.scalars(select(Map.thumbnail_path).where(Map.user_id == user.id))
        ).all()
        if k
    ]
    await session.delete(user)
    await session.commit()
    for key in keys:
        await storage.delete(key)


async def set_password(session: AsyncSession, email: str, password: str) -> bool:
    """For the operator: set a new password and sign the account out everywhere."""
    user = await session.scalar(select(User).where(func.lower(User.email) == email.lower()))
    if user is None:
        return False
    user.password_hash = hash_password(password)
    user.token_version += 1
    await session.commit()
    return True
