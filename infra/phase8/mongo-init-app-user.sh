#!/bin/sh
set -eu
: "${MONGO_ROOT_USER:?MONGO_ROOT_USER is required}"
: "${MONGO_ROOT_PASSWORD:?MONGO_ROOT_PASSWORD is required}"
: "${MONGO_APP_USER:?MONGO_APP_USER is required}"
: "${MONGO_APP_PASSWORD:?MONGO_APP_PASSWORD is required}"

mongosh --quiet --host mongo:27017 \
  --username "$MONGO_ROOT_USER" \
  --password "$MONGO_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --eval '
    const app = db.getSiblingDB("simtrace");
    const existing = app.getUser(process.env.MONGO_APP_USER);
    if (!existing) {
      app.createUser({
        user: process.env.MONGO_APP_USER,
        pwd: process.env.MONGO_APP_PASSWORD,
        roles: [{ role: "readWrite", db: "simtrace" }]
      });
      print("Created least-privilege SIMTRACE application user.");
    } else {
      print("SIMTRACE application user already exists; no password rotation performed.");
    }
  '
