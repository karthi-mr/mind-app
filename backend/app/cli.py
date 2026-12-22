"""Maintenance commands: `python -m app.cli cleanup-uploads [--grace-days N]`."""

import argparse
import asyncio
from datetime import timedelta

from app.db import SessionLocal
from app.services.upload_cleanup import UNUSED_UPLOAD_GRACE, delete_unused_uploads
from app.storage import get_storage


async def _cleanup(grace_days: int) -> int:
    async with SessionLocal() as session:
        return await delete_unused_uploads(session, get_storage(), timedelta(days=grace_days))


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
    args = parser.parse_args(argv)
    if args.command == "cleanup-uploads":
        deleted = asyncio.run(_cleanup(args.grace_days))
        print(f"Deleted {deleted} unused upload(s).")


if __name__ == "__main__":
    main()
