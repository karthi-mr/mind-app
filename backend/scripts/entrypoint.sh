#!/bin/sh
set -e
# Compose already waits for the db healthcheck; retry briefly anyway in case of a race.
tries=0
until alembic upgrade head; do
  tries=$((tries + 1))
  if [ "$tries" -ge 10 ]; then
    echo "migrations failed after $tries attempts" >&2
    exit 1
  fi
  echo "database not ready, retrying in 2s..." >&2
  sleep 2
done
exec "$@"
