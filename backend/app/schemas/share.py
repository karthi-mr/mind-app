import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ShareCreate(BaseModel):
    # Optional: anyone with the link must also type this.
    password: str | None = Field(default=None, min_length=4, max_length=200)
    # Optional: the link stops working this many days from now.
    expires_in_days: int | None = Field(default=None, ge=1, le=365)


class ShareOut(BaseModel):
    id: uuid.UUID
    token: str
    has_password: bool
    expires_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class ShareUnlock(BaseModel):
    password: str = Field(min_length=1, max_length=200)


class PublicSheet(BaseModel):
    id: uuid.UUID
    title: str
    content: dict[str, Any]


class PublicMap(BaseModel):
    title: str
    updated_at: datetime
    sheets: list[PublicSheet]
