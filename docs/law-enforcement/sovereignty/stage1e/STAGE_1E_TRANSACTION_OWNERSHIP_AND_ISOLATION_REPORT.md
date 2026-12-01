# Transaction ownership and isolation

**Status: IMPLEMENTED AT HELPER LEVEL / STATICALLY VERIFIED; DATABASE VERIFIED: NO.**

Added `withConnectionTransaction(connection, work)` and `assertSessionBelongsToConnection(connection, session)` in `authorityDependencies.ts`. A transaction requires a ready supplied connection, creates its session from that connection, verifies the session client, and always ends the session. Repository methods accept optional explicit sessions and pass them to Mongoose operations.

Legacy officer and investigation services still call `mongoose.startSession()` and therefore remain a cutover blocker. Cross-connection transaction behavior, rollback, concurrency and connection-loss behavior were not tested against a replica set. No mocked test is represented as database verification.

