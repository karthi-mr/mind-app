import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.sheet import SheetContent


class SheetSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    map_id: uuid.UUID
    title: str
    position: int
    updated_at: datetime


class SheetOut(SheetSummary):
    revision: int
    content: dict[str, Any]


class SheetSave(BaseModel):
    content: SheetContent
    revision: int = Field(ge=1)


class SaveResult(BaseModel):
    revision: int
    updated_at: datetime
