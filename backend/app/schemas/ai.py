from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

Title = Annotated[str, StringConstraints(max_length=500)]


class AIStatus(BaseModel):
    enabled: bool
    provider: str | None
    model: str | None


class GenerateIn(BaseModel):
    prompt: str = Field(min_length=1, max_length=2000)


class ExpandIn(BaseModel):
    # Titles from the central topic down to the topic being expanded.
    path: list[Title] = Field(min_length=1, max_length=50)
    existing: list[Title] = Field(default_factory=list, max_length=200)
    count: int = Field(default=5, ge=1, le=15)


class SummariseIn(BaseModel):
    path: list[Title] = Field(min_length=1, max_length=50)
    outline: str = Field(min_length=1, max_length=40000)


class ConvertIn(BaseModel):
    text: str = Field(min_length=1, max_length=40000)


AIAction = Literal["generate", "expand", "summarise", "convert"]
