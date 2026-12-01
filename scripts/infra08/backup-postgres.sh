#!/usr/bin/env bash
set -euo pipefail
: "${POSTGRES_URL:?POSTGRES_URL is required}"
OUT_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$OUT_DIR/simtrace-$STAMP.dump"
pg_dump "$POSTGRES_URL" --format=custom --no-owner --no-privileges --file="$FILE"
pg_restore --list "$FILE" >/dev/null
echo "Backup verified: $FILE"
