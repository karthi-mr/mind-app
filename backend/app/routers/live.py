"""WebSocket for live editing: presence (cursors, selections) and save notifications."""

import json
import math
import secrets
import time
import uuid
from typing import Any
from urllib.parse import urlparse

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.config import get_settings
from app.db import SessionLocal
from app.deps import ACCESS_COOKIE
from app.errors import ApiError
from app.models import User
from app.services.access import map_access
from app.services.live import Peer, color_for, rooms
from app.services.security import token_claims

router = APIRouter(tags=["live"])

MAX_MESSAGE = 4096
MAX_PER_SECOND = 40


def _same_origin(ws: WebSocket) -> bool:
    """The page opening the socket must be served from this app's own address."""
    origin = ws.headers.get("origin")
    if not origin:
        return True  # not a browser
    if origin.rstrip("/") in get_settings().cors_origins:
        return True  # e.g. the dev server, which proxies to the API
    host = ws.headers.get("x-forwarded-host") or ws.headers.get("host") or ""
    return urlparse(origin).netloc.lower() == host.split(",")[0].strip().lower()


def _number(value: Any) -> float | None:
    if isinstance(value, int | float) and not isinstance(value, bool) and math.isfinite(value):
        return max(-1e7, min(1e7, float(value)))
    return None


def clean_presence(msg: dict[str, Any]) -> dict[str, Any]:
    """Only the fields we relay, size-limited and type-checked."""
    out: dict[str, Any] = {}
    sheet = msg.get("sheetId")
    out["sheetId"] = sheet[:64] if isinstance(sheet, str) else None
    cursor = msg.get("cursor")
    x = _number(cursor.get("x")) if isinstance(cursor, dict) else None
    y = _number(cursor.get("y")) if isinstance(cursor, dict) else None
    out["cursor"] = {"x": x, "y": y} if x is not None and y is not None else None
    selection = msg.get("selection")
    out["selection"] = (
        [s[:64] for s in selection if isinstance(s, str)][:50]
        if isinstance(selection, list)
        else []
    )
    editing = msg.get("editing")
    out["editing"] = editing[:64] if isinstance(editing, str) else None
    return out


async def _user_for(ws: WebSocket) -> User | None:
    token = ws.cookies.get(ACCESS_COOKIE)
    claims = token_claims(token, "access") if token else None
    if claims is None:
        return None
    async with SessionLocal() as session:
        user = await session.get(User, claims[0])
        if user is None or user.token_version != claims[1] or user.disabled_at is not None:
            return None
        return user


@router.websocket("/maps/{map_id}/live")
async def live(ws: WebSocket, map_id: uuid.UUID) -> None:
    if not _same_origin(ws):
        await ws.close(code=4403)
        return
    user = await _user_for(ws)
    if user is None:
        await ws.close(code=4401)
        return
    try:
        async with SessionLocal() as session:
            _, role = await map_access(session, map_id, user)
    except ApiError:
        await ws.close(code=4404)
        return
    await ws.accept()
    peer = Peer(
        client_id=secrets.token_urlsafe(9),
        user_id=user.id,
        name=user.display_name,
        color=color_for(user.id),
        role=role,
        ws=ws,
    )
    others = [p.public() for p in rooms.peers(map_id)]
    rooms.join(map_id, peer)
    await ws.send_json(
        {"type": "welcome", "clientId": peer.client_id, "self": peer.public(), "peers": others}
    )
    await rooms.broadcast(map_id, {"type": "join", "peer": peer.public()}, exclude=peer.client_id)
    window_start, count = time.monotonic(), 0
    try:
        while True:
            raw = await ws.receive_text()
            now = time.monotonic()
            if now - window_start >= 1:
                window_start, count = now, 0
            count += 1
            if count > MAX_PER_SECOND or len(raw) > MAX_MESSAGE:
                continue  # drop floods and oversized messages
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(msg, dict):
                continue
            if msg.get("type") == "presence":
                peer.state = clean_presence(msg)
                await rooms.broadcast(
                    map_id,
                    {"type": "presence", "clientId": peer.client_id, **peer.state},
                    exclude=peer.client_id,
                )
            elif msg.get("type") == "ping":
                await ws.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        rooms.leave(map_id, peer.client_id)
        await rooms.broadcast(map_id, {"type": "leave", "clientId": peer.client_id})
