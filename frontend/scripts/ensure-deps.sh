#!/bin/sh
# Dev containers keep node_modules in a named volume; reinstall when package-lock.json changes.
set -e
hash=$(sha1sum package-lock.json | cut -d' ' -f1)
if [ "$(cat node_modules/.lock-hash 2>/dev/null)" != "$hash" ]; then
  echo "package-lock.json changed: running npm ci" >&2
  npm ci --no-audit --no-fund
  echo "$hash" > node_modules/.lock-hash
fi
exec "$@"
