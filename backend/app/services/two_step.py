"""Two-step sign-in: codes from an authenticator app (TOTP, RFC 6238) and recovery codes."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote, urlencode

import segno

from app.errors import ApiError
from app.models import User
from app.services.rate_limit import SlidingWindowLimiter

ISSUER = "MindForge"
STEP_SECONDS = 30
DIGITS = 6
# Accept the code before and after the current one, for clocks that are a little off.
DRIFT_STEPS = 1
RECOVERY_CODES = 10
# No 0/o/1/i/l: these get read off paper.
_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"

# Per account, whatever address the guesses come from: six digits need a tight limit.
WRONG_CODES_ALLOWED = 5
wrong_codes = SlidingWindowLimiter(window_seconds=300)


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode()


def code_at(secret: str, step: int) -> str:
    digest = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    number = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(number % 10**DIGITS).zfill(DIGITS)


def current_step(now: float | None = None) -> int:
    return int((time.time() if now is None else now) // STEP_SECONDS)


def matching_step(secret: str, code: str, after: int = -1, now: float | None = None) -> int | None:
    """The time step `code` belongs to, if it's valid now and later than step `after`."""
    here = current_step(now)
    for step in range(here - DRIFT_STEPS, here + DRIFT_STEPS + 1):
        if step > after and hmac.compare_digest(code_at(secret, step).encode(), code.encode()):
            return step
    return None


def otpauth_uri(secret: str, email: str) -> str:
    label = quote(f"{ISSUER}:{email}")
    query = urlencode(
        {"secret": secret, "issuer": ISSUER, "digits": DIGITS, "period": STEP_SECONDS}
    )
    return f"otpauth://totp/{label}?{query}"


def qr_data_uri(text: str) -> str:
    """An SVG image to scan; dark on white in both light and dark mode."""
    return str(segno.make(text, error="m").svg_data_uri(scale=5, border=3, light="#fff"))


def _hash(code: str) -> str:
    # The codes are random (about 49 bits), so a plain hash can't be looked up in practice.
    return hashlib.sha256(code.encode()).hexdigest()


def _tidy(code: str) -> str:
    return "".join(c for c in code.lower() if c.isalnum())


def new_recovery_codes() -> tuple[list[str], list[str]]:
    """(codes to show once, hashes to store)."""
    raw = ["".join(secrets.choice(_ALPHABET) for _ in range(10)) for _ in range(RECOVERY_CODES)]
    return [f"{c[:5]}-{c[5:]}" for c in raw], [_hash(c) for c in raw]


def use_code(user: User, code: str) -> bool:
    """Check a code and use it up: neither an app code nor a recovery code works twice.

    The caller holds a row lock on the user and commits.
    """
    tidy = _tidy(code)
    if user.totp_secret is None or not tidy:
        return False
    if len(tidy) == DIGITS and tidy.isascii() and tidy.isdigit():
        step = matching_step(user.totp_secret, tidy, after=user.totp_last_step)
        if step is None:
            return False
        user.totp_last_step = step
        return True
    hashed = _hash(tidy)
    if hashed not in user.recovery_codes:
        return False
    user.recovery_codes = [h for h in user.recovery_codes if h != hashed]
    return True


def require_code(user: User, code: str) -> None:
    """`use_code`, refusing further guesses for a while after a few wrong ones."""
    key = str(user.id)
    if wrong_codes.full(key, WRONG_CODES_ALLOWED):
        raise ApiError(429, "rate_limited", "Too many wrong codes. Try again in five minutes.")
    if not use_code(user, code):
        wrong_codes.hit(key, WRONG_CODES_ALLOWED)
        raise ApiError(403, "wrong_code", "That code isn't right, or was already used")


def turn_off(user: User) -> None:
    user.totp_secret = None
    user.totp_enabled_at = None
    user.totp_last_step = 0
    user.recovery_codes = []
