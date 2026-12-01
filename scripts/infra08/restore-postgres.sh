#!/usr/bin/env bash
set -euo pipefail
: "${POSTGRES_URL:?POSTGRES_URL is required}"
: "${BACKUP_FILE:?BACKUP_FILE is required}"
: "${RESTORE_CONFIRM:?RESTORE_CONFIRM=YES is required for destructive restore}"
[[ "$RESTORE_CONFIRM" == "YES" ]] || { echo 'Restore confirmation must be YES' >&2; exit 2; }
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$POSTGRES_URL" "$BACKUP_FILE"
echo "Restore completed: $BACKUP_FILE"
