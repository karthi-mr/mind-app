"""Maintenance commands.

python -m app.cli cleanup-uploads [--grace-days N]
python -m app.cli set-password --email you@example.com   (asks for the new password)
python -m app.cli admin --email you@example.com [--revoke]
python -m app.cli reset-two-step --email you@example.com
"""

import argparse
import asyncio
import getpass
import sys
from datetime import timedelta

from sqlalchemy import func, select

from app.db import SessionLocal
from app.models import User
from app.services.account import set_password
from app.services.two_step import turn_off
from app.services.upload_cleanup import UNUSED_UPLOAD_GRACE, delete_unused_uploads
from app.storage import get_storage


async def _cleanup(grace_days: int) -> int:
    async with SessionLocal() as session:
        return await delete_unused_uploads(session, get_storage(), timedelta(days=grace_days))


async def _set_password(email: str, password: str) -> bool:
    async with SessionLocal() as session:
        return await set_password(session, email, password)


async def _set_admin(email: str, admin: bool) -> bool:
    async with SessionLocal() as session:
        user = await session.scalar(select(User).where(func.lower(User.email) == email.lower()))
        if user is None:
            return False
        user.is_admin = admin
        await session.commit()
        return True


async def _reset_two_step(email: str) -> bool:
    async with SessionLocal() as session:
        user = await session.scalar(select(User).where(func.lower(User.email) == email.lower()))
        if user is None:
            return False
        turn_off(user)
        await session.commit()
        return True


def _read_new_password() -> str:
    if not sys.stdin.isatty():
        return sys.stdin.readline().rstrip("\n")
    first = getpass.getpass("New password: ")
    if first != getpass.getpass("Repeat it: "):
        raise SystemExit("The passwords don't match.")
    return first


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    clean = sub.add_parser("cleanup-uploads", help="Delete uploads no map refers to any more")
    clean.add_argument(
        "--grace-days",
        type=int,
        default=UNUSED_UPLOAD_GRACE.days,
        help="Keep unused uploads younger than this (default: %(default)s)",
    )
    reset = sub.add_parser("set-password", help="Set a new password for an account")
    reset.add_argument("--email", required=True)
    admin = sub.add_parser("admin", help="Make an account an administrator (or not)")
    admin.add_argument("--email", required=True)
    admin.add_argument("--revoke", action="store_true", help="Take administration away")
    two_step = sub.add_parser("reset-two-step", help="Turn two-step sign-in off for an account")
    two_step.add_argument("--email", required=True)
    args = parser.parse_args(argv)
    if args.command == "reset-two-step":
        if not asyncio.run(_reset_two_step(args.email)):
            raise SystemExit(f"No account with the email {args.email}.")
        print(f"Two-step sign-in is off for {args.email}; the password alone signs in.")
        return
    if args.command == "admin":
        if not asyncio.run(_set_admin(args.email, not args.revoke)):
            raise SystemExit(f"No account with the email {args.email}.")
        print(f"{args.email} is {'no longer' if args.revoke else 'now'} an administrator.")
        return
    if args.command == "set-password":
        password = _read_new_password()
        if len(password) < 8:
            raise SystemExit("Use at least 8 characters.")
        if not asyncio.run(_set_password(args.email, password)):
            raise SystemExit(f"No account with the email {args.email}.")
        print(f"Password changed for {args.email}; it is signed out everywhere.")
        return
    if args.command == "cleanup-uploads":
        deleted = asyncio.run(_cleanup(args.grace_days))
        print(f"Deleted {deleted} unused upload(s).")


if __name__ == "__main__":
    main()
