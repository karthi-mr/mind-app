"""Maintenance commands.

python -m app.cli cleanup-uploads [--grace-days N]
python -m app.cli set-password --email you@example.com   (asks for the new password)
"""

import argparse
import asyncio
import getpass
import sys
from datetime import timedelta

from app.db import SessionLocal
from app.services.account import set_password
from app.services.upload_cleanup import UNUSED_UPLOAD_GRACE, delete_unused_uploads
from app.storage import get_storage


async def _cleanup(grace_days: int) -> int:
    async with SessionLocal() as session:
        return await delete_unused_uploads(session, get_storage(), timedelta(days=grace_days))


async def _set_password(email: str, password: str) -> bool:
    async with SessionLocal() as session:
        return await set_password(session, email, password)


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
    args = parser.parse_args(argv)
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
