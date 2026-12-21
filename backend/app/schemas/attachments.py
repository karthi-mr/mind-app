import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, computed_field


class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    map_id: uuid.UUID
    filename: str
    mime: str
    size: int
    created_at: datetime

    @computed_field  # type: ignore[prop-decorator]
    @property
    def url(self) -> str:
        return f"/api/attachments/{self.id}"
