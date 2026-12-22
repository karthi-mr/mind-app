"""Passkeys (WebAuthn): signing in with a fingerprint, face or screen lock.

The device proves two things at once, that it holds the key and that its owner unlocked it
(user verification is required), so a passkey sign-in doesn't also ask for a two-step code.
"""

import secrets
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

from fastapi import Request
from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import base64url_to_bytes
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialCreationOptions,
    PublicKeyCredentialDescriptor,
    PublicKeyCredentialRequestOptions,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)
from webauthn.registration.verify_registration_response import VerifiedRegistration

from app.config import get_settings
from app.errors import ApiError
from app.models import Passkey, User

RP_NAME = "MindForge"
CHALLENGE_SECONDS = 300
MAX_PENDING = 10_000


@dataclass(frozen=True)
class Site:
    """Where the browser says it is: passkeys belong to a host name."""

    rp_id: str
    origins: list[str]


def site_of(request: Request) -> Site:
    """The browser signs the origin it is really on, and a passkey only answers to its own host,
    so taking the host from the request can't make a passkey for one site work on another."""
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or "localhost"
    host = host.split(",")[0].strip()
    name = urlsplit(f"//{host}").hostname or "localhost"
    origins = [f"https://{host}", f"http://{host}"]
    origins += [o for o in get_settings().cors_origins if urlsplit(o).hostname == name]
    return Site(rp_id=name, origins=origins)


class ChallengeStore:
    """Challenges waiting for an answer; each works once. In memory, like the rate limits:
    the backend runs as a single process."""

    def __init__(self) -> None:
        self._pending: dict[str, tuple[bytes, str, float]] = {}

    def issue(self, purpose: str) -> tuple[str, bytes]:
        now = time.monotonic()
        self._pending = {k: v for k, v in self._pending.items() if v[2] > now}
        if len(self._pending) >= MAX_PENDING:
            raise ApiError(429, "rate_limited", "Too many sign-ins at once. Try again shortly.")
        key, challenge = secrets.token_urlsafe(24), secrets.token_bytes(32)
        self._pending[key] = (challenge, purpose, now + CHALLENGE_SECONDS)
        return key, challenge

    def take(self, key: str, purpose: str) -> bytes:
        found = self._pending.pop(key, None)
        if found is None or found[1] != purpose or found[2] <= time.monotonic():
            raise ApiError(400, "expired", "That took too long. Try again.")
        return found[0]

    def reset(self) -> None:
        self._pending.clear()


challenges = ChallengeStore()


def registration_options(
    site: Site, user: User, existing: list[Passkey], challenge: bytes
) -> PublicKeyCredentialCreationOptions:
    return generate_registration_options(
        rp_id=site.rp_id,
        rp_name=RP_NAME,
        user_id=user.id.bytes,
        user_name=user.email,
        user_display_name=user.display_name,
        challenge=challenge,
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.REQUIRED,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
        exclude_credentials=[PublicKeyCredentialDescriptor(id=p.credential_id) for p in existing],
    )


def check_registration(
    site: Site, credential: dict[str, Any], challenge: bytes
) -> VerifiedRegistration:
    try:
        return verify_registration_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=site.rp_id,
            expected_origin=site.origins,
            require_user_verification=True,
        )
    except (WebAuthnException, ValueError, KeyError, TypeError) as exc:
        raise ApiError(400, "passkey_failed", "That passkey couldn't be checked") from exc


def login_options(site: Site, challenge: bytes) -> PublicKeyCredentialRequestOptions:
    # No list of allowed keys: the browser offers the ones it has, and nobody can use this to
    # find out which accounts exist.
    return generate_authentication_options(
        rp_id=site.rp_id,
        challenge=challenge,
        user_verification=UserVerificationRequirement.REQUIRED,
    )


def credential_id(credential: dict[str, Any]) -> bytes:
    try:
        return base64url_to_bytes(str(credential["rawId"]))
    except (KeyError, ValueError) as exc:
        raise ApiError(400, "passkey_failed", "That passkey couldn't be checked") from exc


def check_login(site: Site, passkey: Passkey, credential: dict[str, Any], challenge: bytes) -> int:
    """The passkey's new use count, or an error if the signature isn't right."""
    try:
        return verify_authentication_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=site.rp_id,
            expected_origin=site.origins,
            credential_public_key=passkey.public_key,
            credential_current_sign_count=passkey.sign_count,
            require_user_verification=True,
        ).new_sign_count
    except (WebAuthnException, ValueError, KeyError, TypeError) as exc:
        raise ApiError(401, "passkey_failed", "That passkey didn't work") from exc
