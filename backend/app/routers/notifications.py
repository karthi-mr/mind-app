"""The notification bell: mentions, maps shared with you, and task reminders."""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update

from app.deps import CurrentUser, DbSession
from app.models import Map, Notification
from app.services import map_ops

router = APIRouter(tags=["notifications"])

LIMIT = 50


class NotificationOut(BaseModel):
    id: uuid.UUID
    kind: Literal["mention", "shared", "due"]
    map_id: uuid.UUID
    map_title: str
    sheet_id: uuid.UUID | None
    topic_id: str | None
    actor_name: str
    text: str
    created_at: datetime
    read: bool


class NotificationList(BaseModel):
    items: list[NotificationOut]
    unread: int


class MarkRead(BaseModel):
    # None: every notification.
    ids: list[uuid.UUID] | None = Field(default=None, max_length=200)


@router.get("/notifications", response_model=NotificationList)
async def list_notifications(user: CurrentUser, session: DbSession) -> NotificationList:
    rows = await session.execute(
        select(Notification, Map.title)
        .join(Map, Map.id == Notification.map_id)
        .where(Notification.user_id == user.id, Map.deleted_at.is_(None))
        .order_by(Notification.created_at.desc(), Notification.id)
        .limit(LIMIT)
    )
    unread = await session.scalar(
        select(func.count())
        .select_from(Notification)
        .join(Map, Map.id == Notification.map_id)
        .where(
            Notification.user_id == user.id,
            Notification.read_at.is_(None),
            Map.deleted_at.is_(None),
        )
    )
    items = [
        NotificationOut(
            id=n.id,
            kind=n.kind if n.kind in ("mention", "due") else "shared",
            map_id=n.map_id,
            map_title=title,
            sheet_id=n.sheet_id,
            topic_id=n.topic_id,
            actor_name=n.actor_name,
            text=n.text,
            created_at=n.created_at,
            read=n.read_at is not None,
        )
        for n, title in rows.all()
    ]
    return NotificationList(items=items, unread=unread or 0)


@router.post("/notifications/read", status_code=204)
async def mark_read(body: MarkRead, user: CurrentUser, session: DbSession) -> Response:
    stmt = update(Notification).where(
        Notification.user_id == user.id, Notification.read_at.is_(None)
    )
    if body.ids is not None:
        stmt = stmt.where(Notification.id.in_(body.ids))
    await session.execute(stmt.values(read_at=map_ops.now()))
    await session.commit()
    return Response(status_code=204)
