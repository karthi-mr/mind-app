import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

TeamRole = Literal["owner", "member"]


class TeamIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class TeamOut(BaseModel):
    id: uuid.UUID
    name: str
    role: TeamRole
    member_count: int
    created_at: datetime


class TeamMemberOut(BaseModel):
    user_id: uuid.UUID
    display_name: str
    email: str
    role: TeamRole


class TeamMemberIn(BaseModel):
    email: EmailStr
    role: TeamRole = "member"


class TeamRoleIn(BaseModel):
    role: TeamRole
