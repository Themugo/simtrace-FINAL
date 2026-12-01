#!/bin/sh
set -eu
: "${MONGO_ROOT_USER:?MONGO_ROOT_USER is required}"
: "${MONGO_ROOT_PASSWORD:?MONGO_ROOT_PASSWORD is required}"
mongosh --quiet --host mongo:27017 \
  --username "$MONGO_ROOT_USER" \
  --password "$MONGO_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --eval '
    try {
      const status = rs.status();
      if (status.ok !== 1) throw new Error("Replica set status is not healthy");
      print("Replica set already initialized: " + status.set);
    } catch (error) {
      const result = rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "mongo:27017", priority: 1 }] });
      if (result.ok !== 1) throw new Error("Replica set initialization failed: " + JSON.stringify(result));
      print("Initialized single-node transaction-capable rs0 replica set.");
    }
    let primary = false;
    for (let i = 0; i < 60; i++) {
      try { if (db.hello().isWritablePrimary) { primary = true; break; } } catch (_) {}
      sleep(1000);
    }
    if (!primary) throw new Error("Replica set did not elect a primary within 60 seconds");
    print("Writable primary elected.");
  '
