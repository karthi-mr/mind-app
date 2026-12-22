"""What ops/backup.sh has saved. The backend only looks; it can't write or read the contents."""

import re
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

_DUMP = re.compile(r"^mindforge-(\d{8}-\d{6})\.dump$")


@dataclass(frozen=True)
class Backup:
    name: str
    created_at: datetime
    size: int


@dataclass(frozen=True)
class BackupState:
    items: list[Backup]  # newest first
    last_error: str | None


def read(backup_dir: str) -> BackupState:
    folder = Path(backup_dir) / "auto"
    items: list[Backup] = []
    try:
        names = [p.name for p in folder.iterdir()]
    except OSError:
        return BackupState([], None)
    for name in names:
        match = _DUMP.match(name)
        if not match:
            continue
        try:
            created = datetime.strptime(match[1], "%Y%m%d-%H%M%S").replace(tzinfo=UTC)
            size = (folder / name).stat().st_size
        except (ValueError, OSError):
            continue  # not one of ours, or just rotated away
        uploads = folder / f"uploads-{match[1]}.tar.gz"
        if uploads.exists():
            size += uploads.stat().st_size
        items.append(Backup(name, created, size))
    items.sort(key=lambda b: b.created_at, reverse=True)
    try:
        error = (folder / "last-error").read_text(errors="replace").strip()[:300] or None
    except OSError:
        error = None
    return BackupState(items, error)
