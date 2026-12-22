import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    display_name: str = Field(min_length=1, max_length=120)


class LoginIn(BaseModel):
    # Deliberately not EmailStr: a login only needs to match a stored address.
    email: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1, max_length=200)
    # From the authenticator app, or a recovery code; needed when two-step sign-in is on.
    code: str | None = Field(default=None, max_length=20)


class Preferences(BaseModel):
    """Saved on the account so they follow the user to every browser."""

    # None: not chosen on this account yet (the browser's own choice stands).
    theme: Literal["system", "light", "dark"] | None = None
    accent: str | None = Field(default=None, pattern=r"^[a-z]{1,20}$")
    # A notification when a task on one of your maps is due today or overdue.
    task_reminders: bool = True


class PreferencesIn(BaseModel):
    """Only the fields sent change."""

    theme: Literal["system", "light", "dark"] | None = None
    accent: str | None = Field(default=None, pattern=r"^[a-z]{1,20}$")
    task_reminders: bool | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    display_name: str
    created_at: datetime
    is_admin: bool = False
    two_step: bool = False
    preferences: Preferences = Field(default_factory=Preferences)

    @field_validator("preferences", mode="before")
    @classmethod
    def _stored(cls, value: Any) -> Any:
        # Unknown or broken stored values fall back to the defaults.
        if not isinstance(value, dict):
            return {}
        try:
            return Preferences.model_validate(value).model_dump()
        except ValueError:
            return {}


class ProfileIn(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    email: EmailStr | None = None
    # Required to change the email address, so a left-open session can't take the account.
    current_password: str | None = Field(default=None, max_length=200)


class PasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=8, max_length=200)


class DeleteAccountIn(BaseModel):
    password: str = Field(min_length=1, max_length=200)
