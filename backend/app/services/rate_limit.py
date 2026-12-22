import time
from collections import defaultdict, deque

from fastapi import Request

from app.config import get_settings
from app.errors import ApiError


class SlidingWindowLimiter:
    """In-memory per-key sliding window. Fine for a single-instance personal deployment."""

    def __init__(self, window_seconds: float = 60.0) -> None:
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def full(self, key: str, limit: int) -> bool:
        """Whether `key` has used up its limit; doesn't count as a hit."""
        now = time.monotonic()
        hits = self._hits[key]
        while hits and now - hits[0] > self.window:
            hits.popleft()
        return len(hits) >= limit

    def hit(self, key: str, limit: int) -> bool:
        if self.full(key, limit):
            return False
        self._hits[key].append(time.monotonic())
        return True

    def reset(self) -> None:
        self._hits.clear()


auth_limiter = SlidingWindowLimiter()


async def limit_auth(request: Request) -> None:
    client = request.client.host if request.client else "unknown"
    key = f"{client}:{request.url.path}"
    if not auth_limiter.hit(key, get_settings().auth_rate_limit_per_minute):
        raise ApiError(429, "rate_limited", "Too many attempts. Try again in a minute.")
