#!/bin/sh
# Automatic backups: the database and the uploaded files, once every BACKUP_EVERY_HOURS.
#
#   backup.sh          run for ever (the "backup" service in docker-compose.yml)
#   backup.sh once     make one backup now and exit (`make backup-now`)
#
# Each backup is a pair in /backups/auto: mindforge-<UTC time>.dump (restore with
# `make restore-db`) and uploads-<same time>.tar.gz (`make restore-uploads`).
set -u
umask 077

DIR=${BACKUP_DIR:-/backups}/auto
UPLOADS=${UPLOAD_DIR:-/data/uploads}
EVERY=${BACKUP_EVERY_HOURS:-24}
KEEP=${BACKUP_KEEP:-14}
export PGPASSWORD="${POSTGRES_PASSWORD:-}"

case "$EVERY" in '' | *[!0-9]*) echo "BACKUP_EVERY_HOURS must be a whole number" >&2; exit 1 ;; esac
case "$KEEP" in '' | *[!0-9]* | 0) echo "BACKUP_KEEP must be 1 or more" >&2; exit 1 ;; esac

mkdir -p "$DIR"
# The app reads names and sizes from here, not contents.
chmod 755 "$DIR"
# Files belong to whoever owns the backups folder, so `make restore-db` can read them.
OWNER=$(stat -c %u:%g "$(dirname "$DIR")")

fail() {
  echo "Backup failed: $1" >&2
  printf '%s\n' "$1" > "$DIR/last-error"
  chmod 644 "$DIR/last-error"
  rm -f "$DIR"/*.partial
  return 1
}

backup() {
  stamp=$(date -u +%Y%m%d-%H%M%S)
  dump="$DIR/mindforge-$stamp.dump"
  files="$DIR/uploads-$stamp.tar.gz"
  rm -f "$DIR"/*.partial
  # The database first: files are only deleted a week after the last map stops using them,
  # so everything the dump mentions is still there.
  pg_dump -h "${POSTGRES_HOST:-db}" -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom \
    > "$dump.partial" || { fail "the database couldn't be read"; return 1; }
  pg_restore --list "$dump.partial" > /dev/null \
    || { fail "the database backup didn't pass its check"; return 1; }
  tar -czf "$files.partial" -C "$UPLOADS" . \
    || { fail "the uploaded files couldn't be read"; return 1; }
  chown "$OWNER" "$dump.partial" "$files.partial" 2>/dev/null
  # The dump is named last: a backup counts once its .dump exists.
  mv "$files.partial" "$files" && mv "$dump.partial" "$dump" \
    || { fail "the backup couldn't be saved"; return 1; }
  rm -f "$DIR/last-error"
  echo "Backed up to $(basename "$dump")"
  # Only after a good backup are the oldest ones removed.
  ls -1 "$DIR" | grep '^mindforge-[0-9-]*\.dump$' | sort -r | tail -n +$((KEEP + 1)) \
    | while read -r old; do
        rm -f "$DIR/$old" "$DIR/uploads-$(echo "$old" | sed 's/^mindforge-//; s/\.dump$//').tar.gz"
      done
}

if [ "${1:-}" = once ]; then
  backup
  exit $?
fi

trap 'exit 0' TERM INT
pause() { sleep "$1" & wait $!; }

if [ "$EVERY" -eq 0 ]; then
  echo "Automatic backups are off (BACKUP_EVERY_HOURS=0)"
  while true; do pause 86400; done
fi

echo "Backing up every $EVERY hour(s), keeping the latest $KEEP"
while true; do
  # Check often rather than sleep for a day: a laptop that was asleep or off catches up.
  newest=$(ls -1 "$DIR" | grep '^mindforge-[0-9-]*\.dump$' | sort | tail -n 1)
  age=$((EVERY * 3600))
  [ -n "$newest" ] && age=$(($(date +%s) - $(stat -c %Y "$DIR/$newest")))
  if [ "$age" -ge $((EVERY * 3600)) ]; then
    backup || true
  fi
  pause 600
done
