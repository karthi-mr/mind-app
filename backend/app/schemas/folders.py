import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class FolderCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    parent_id: uuid.UUID | None = None
    # A folder in a team's space (the user must be in the team).
    team_id: uuid.UUID | None = None


class FolderUpdate(BaseModel):
    """Only the fields sent are changed; `parent_id: null` moves a folder to the top level."""

    name: str | None = Field(default=None, min_length=1, max_length=200)
    parent_id: uuid.UUID | None = None


class FolderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    parent_id: uuid.UUID | None
    team_id: uuid.UUID | None = None
    created_at: datetime
