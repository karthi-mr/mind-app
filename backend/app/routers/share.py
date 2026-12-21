"""Read-only share links: create, list and revoke them, and the public viewer's endpoints.

A link is an unguessable token. A password-protected link is unlocked by posting the password,
which sets a short-lived cookie scoped to that link's public path.
"""

import copy
import secrets
import uuid
from datetime import timedelta
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Request, Response
from sqlalchemy import select

from app.config import get_settings
from app.deps import CurrentUser, DbSession
from app.errors import ApiError
from app.models import Attachment, Map, ShareLink
from app.routers.attachments import Storage
from app.routers.sheets import owned_map
from app.schemas.share import PublicMap, PublicSheet, ShareCreate, ShareOut, ShareUnlock
from app.services import map_ops
from app.services.files import IMAGE_MIMES
from app.services.rate_limit import auth_limiter
from app.services.security import (
    SHARE_UNLOCK_LIFETIME,
    create_token,
    decode_token,
    hash_password,
    verify_password,
)

router = APIRouter(tags=["share"])

UNLOCK_COOKIE = "mf_share"
GONE = "This link isn't available. It may have expired or been turned off."


def _out(link: ShareLink) -> ShareOut:
    return ShareOut(
        id=link.id,
        token=link.token,
        has_password=link.password_hash is not None,
        expires_at=link.expires_at,
        revoked_at=link.revoked_at,
        created_at=link.created_at,
    )


@router.post("/maps/{map_id}/shares", response_model=ShareOut, status_code=201)
async def create_share(
    map_id: uuid.UUID, body: ShareCreate, user: CurrentUser, session: DbSession
) -> ShareOut:
    await owned_map(session, map_id, user)
    link = ShareLink(
        map_id=map_id,
        token=secrets.token_urlsafe(32),
        password_hash=hash_password(body.password) if body.password else None,
        expires_at=(
            map_ops.now() + timedelta(days=body.expires_in_days) if body.expires_in_days else None
        ),
    )
    session.add(link)
    await session.commit()
    await session.refresh(link)
    return _out(link)


@router.get("/maps/{map_id}/shares", response_model=list[ShareOut])
async def list_shares(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> list[ShareOut]:
    await owned_map(session, map_id, user)
    rows = await session.scalars(
        select(ShareLink).where(ShareLink.map_id == map_id).order_by(ShareLink.created_at.desc())
    )
    return [_out(link) for link in rows.all()]


@router.delete("/shares/{share_id}", response_model=ShareOut)
async def revoke_share(share_id: uuid.UUID, user: CurrentUser, session: DbSession) -> ShareOut:
    link = await session.get(ShareLink, share_id)
    if link is None:
        raise ApiError(404, "not_found", "Share link not found")
    await owned_map(session, link.map_id, user)
    if link.revoked_at is None:
        link.revoked_at = map_ops.now()
        await session.commit()
        await session.refresh(link)
    return _out(link)


# ---- public ------------------------------------------------------------------------------


async def _live_link(session: DbSession, token: str) -> tuple[ShareLink, Map]:
    """The link and its map, if the link still works; one answer for every failure."""
    link = await session.scalar(select(ShareLink).where(ShareLink.token == token))
    if link is None or link.revoked_at is not None:
        raise ApiError(404, "not_found", GONE)
    if link.expires_at is not None and link.expires_at <= map_ops.now():
        raise ApiError(404, "not_found", GONE)
    found = await session.get(Map, link.map_id)
    if found is None or found.deleted_at is not None:
        raise ApiError(404, "not_found", GONE)
    return link, found


def _check_unlocked(request: Request, link: ShareLink) -> None:
    if link.password_hash is None:
        return
    unlocked = decode_token(request.cookies.get(UNLOCK_COOKIE, ""), "share")
    if unlocked != link.id:
        raise ApiError(401, "password_required", "This map is protected by a password")


def _public_content(content: dict[str, Any], token: str) -> dict[str, Any]:
    """The sheet as the viewer sees it: comments removed, images served through the link."""
    out = copy.deepcopy(content)
    for topic in out.get("topics", {}).values():
        topic["comments"] = []
        image = topic.get("image")
        if image and image.get("attachmentId"):
            image["src"] = f"/api/public/{token}/attachments/{image['attachmentId']}"
    return out


@router.get("/public/{token}", response_model=PublicMap)
async def public_map(token: str, request: Request, session: DbSession) -> PublicMap:
    link, found = await _live_link(session, token)
    _check_unlocked(request, link)
    sheets = await map_ops.sheets_of(session, found.id)
    return PublicMap(
        title=found.title,
        updated_at=found.updated_at,
        sheets=[
            PublicSheet(id=s.id, title=s.title, content=_public_content(s.content, token))
            for s in sheets
        ],
    )


@router.post("/public/{token}/unlock", status_code=204)
async def unlock(
    token: str, body: ShareUnlock, request: Request, response: Response, session: DbSession
) -> Response:
    client = request.client.host if request.client else "unknown"
    if not auth_limiter.hit(f"{client}:share:{token}", get_settings().auth_rate_limit_per_minute):
        raise ApiError(429, "rate_limited", "Too many attempts. Try again in a minute.")
    link, _ = await _live_link(session, token)
    if link.password_hash is None:
        return Response(status_code=204)
    if not verify_password(link.password_hash, body.password):
        raise ApiError(401, "wrong_password", "That password isn't right")
    out = Response(status_code=204)
    out.set_cookie(
        UNLOCK_COOKIE,
        create_token(link.id, "share"),
        max_age=int(SHARE_UNLOCK_LIFETIME.total_seconds()),
        path=f"/api/public/{token}",
        httponly=True,
        secure=get_settings().cookie_secure,
        samesite="lax",
    )
    return out


@router.get("/public/{token}/attachments/{attachment_id}")
async def public_attachment(
    token: str, attachment_id: uuid.UUID, request: Request, session: DbSession, storage: Storage
) -> Response:
    link, found = await _live_link(session, token)
    _check_unlocked(request, link)
    row = await session.get(Attachment, attachment_id)
    if row is None or row.map_id != found.id:
        raise ApiError(404, "not_found", "File not found")
    try:
        data = await storage.read(row.storage_key)
    except FileNotFoundError as exc:
        raise ApiError(404, "not_found", "File not found") from exc
    disposition = "inline" if row.mime in IMAGE_MIMES else "attachment"
    return Response(
        content=data,
        media_type=row.mime,
        headers={
            "Content-Disposition": f"{disposition}; filename*=UTF-8''{quote(row.filename)}",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "private, no-cache",
        },
    )
