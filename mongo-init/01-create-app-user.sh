#!/bin/bash
set -Eeuo pipefail

: "${MONGO_APP_USER:?MONGO_APP_USER is required}"
: "${MONGO_APP_PASSWORD:?MONGO_APP_PASSWORD is required}"
: "${MONGO_INITDB_ROOT_USERNAME:?MongoDB root bootstrap username is required}"
: "${MONGO_INITDB_ROOT_PASSWORD:?MongoDB root bootstrap password is required}"

# Restrict to URI-safe characters so the value can be safely embedded in the
# Mongo shell expression and the application connection URI without escaping.
if [[ ! "$MONGO_APP_USER" =~ ^[A-Za-z0-9_-]{3,64}$ ]]; then
  echo "MONGO_APP_USER must contain 3-64 URI-safe alphanumeric, underscore or hyphen characters" >&2
  exit 1
fi
if [[ ! "$MONGO_APP_PASSWORD" =~ ^[A-Za-z0-9_-]{32,128}$ ]]; then
  echo "MONGO_APP_PASSWORD must contain 32-128 URI-safe alphanumeric, underscore or hyphen characters" >&2
  exit 1
fi

mongosh --quiet \
  --username "$MONGO_INITDB_ROOT_USERNAME" \
  --password "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --eval "db.getSiblingDB('simtrace').createUser({user: '$MONGO_APP_USER', pwd: '$MONGO_APP_PASSWORD', roles: [{role: 'readWrite', db: 'simtrace'}]})"
