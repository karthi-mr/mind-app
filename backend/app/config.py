from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

Effort = Literal["low", "medium", "high", "xhigh", "max"]


class Settings(BaseSettings):
    """All runtime configuration comes from the environment (see .env.example)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["development", "production", "test"] = "production"
    database_url: str = "postgresql+asyncpg://mindforge:mindforge@db:5432/mindforge"

    jwt_secret: str = Field(min_length=16)
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    refresh_token_days: int = 14
    cookie_secure: bool = False

    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:8080"]

    upload_dir: str = "/data/uploads"
    max_upload_mb: int = 20

    # Written by the "backup" service (ops/backup.sh); the backend only reads names and sizes.
    backup_dir: str = "/backups"
    backup_every_hours: int = 24
    backup_keep: int = 14

    auth_rate_limit_per_minute: int = 10

    # AI assist is off unless AI_API_KEY is set (an Anthropic API key).
    ai_api_key: str | None = None
    ai_model: str | None = None  # default: DEFAULT_AI_MODEL
    ai_effort: Effort = "low"
    ai_rate_limit_per_minute: int = 10

    log_level: str = "INFO"

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip().startswith("["):
            return [o.strip() for o in value.split(",") if o.strip()]
        return value

    @property
    def ai_enabled(self) -> bool:
        return bool(self.ai_api_key and self.ai_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()  # values come from the environment
