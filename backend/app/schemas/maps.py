import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class MapCreate(BaseModel):
    title: str = Field(default="Untitled map", min_length=1, max_length=300)
    folder_id: uuid.UUID | None = None


class MapUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    is_starred: bool | None = None


class MapOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    folder_id: uuid.UUID | None
    thumbnail_path: str | None
    is_starred: bool
    archived_at: datetime | None
    deleted_at: datetime | None
    created_at: datetime
    updated_at: datetime
    revision: int


MapSort = Literal["updated_desc", "updated_asc", "title_asc", "title_desc", "created_desc"]
MapView = Literal["active", "starred", "archived", "trash"]
