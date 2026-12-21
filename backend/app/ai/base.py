from collections.abc import AsyncIterator
from typing import Protocol


class AIError(Exception):
    """A request the provider couldn't complete; the message is safe to show the user."""


class AIRefusalError(AIError):
    """The model declined the request."""


class AIProvider(Protocol):
    """Streams the text of one reply. Raises AIError (or a subclass) on failure."""

    name: str

    def stream(self, *, system: str, prompt: str) -> AsyncIterator[str]: ...
