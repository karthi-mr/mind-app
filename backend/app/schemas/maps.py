import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class MapCreate(BaseModel):
    title: str = Field(default="Untitled map", min_length=1, max_length=300)
    folder_id: uuid.UUID | None = None
    # A built-in template or skeleton, or one of the user's own templates.
    template_id: uuid.UUID | None = None
    # Create it in a team's space (the user must be in the team).
    team_id: uuid.UUID | None = None


class MapUpdate(BaseModel):
    """Only the fields sent are changed; `folder_id: null` moves a map out of its folder."""

    title: str | None = Field(default=None, min_length=1, max_length=300)
    is_starred: bool | None = None
    folder_id: uuid.UUID | None = None
    archived: bool | None = None
    # Move into a team's space, or `null` back to the creator's own (creator only).
    team_id: uuid.UUID | None = None


class MapOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    folder_id: uuid.UUID | None
    team_id: uuid.UUID | None = None
    thumbnail_path: str | None
    is_starred: bool
    archived_at: datetime | None
    deleted_at: datetime | None
    created_at: datetime
    updated_at: datetime
    revision: int
    # The caller's role, and for maps shared with them, whose map it is.
    role: Literal["owner", "editor", "viewer"] = "owner"
    owner_name: str | None = None


MapSort = Literal["updated_desc", "updated_asc", "title_asc", "title_desc", "created_desc"]
MapView = Literal["active", "starred", "archived", "trash", "shared"]


class EmptyTrashOut(BaseModel):
    deleted: int
