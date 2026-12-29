"""Versions, templates and search."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class VersionCreate(BaseModel):
    label: str | None = Field(default=None, max_length=200)


class VersionSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    map_id: uuid.UUID
    created_at: datetime
    label: str | None
    is_auto: bool


class VersionSheet(BaseModel):
    id: uuid.UUID
    title: str
    position: int
    content: dict[str, Any]


class VersionOut(VersionSummary):
    sheets: list[VersionSheet]


class RestoreResult(BaseModel):
    revision: int


class TemplateCreate(BaseModel):
    map_id: uuid.UUID
    name: str = Field(min_length=1, max_length=200)
    category: str = Field(default="My templates", min_length=1, max_length=100)
    # Share it with everyone in this team (you must be in it).
    team_id: uuid.UUID | None = None


class TemplateSummary(BaseModel):
    id: uuid.UUID
    name: str
    category: str
    description: str
    is_builtin: bool
    is_skeleton: bool
    # The first sheet, for drawing a preview in the gallery.
    preview: dict[str, Any]
    team_id: uuid.UUID | None = None
    team_name: str | None = None
    # Whether you may delete it: your own, or a team template in a team you own.
    can_delete: bool = False


class TemplateSheet(BaseModel):
    title: str
    content: dict[str, Any]


class TemplateOut(TemplateSummary):
    sheets: list[TemplateSheet]


class SearchHit(BaseModel):
    map_id: uuid.UUID
    map_title: str
    sheet_id: uuid.UUID
    sheet_title: str
    topic_id: str
    text: str
    # Name of the attached file the words were found in; None for the topic itself.
    file: str | None = None
