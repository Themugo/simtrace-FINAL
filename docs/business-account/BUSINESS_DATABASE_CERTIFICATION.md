# Business database certification

**Status: NOT RUN.**

The existing non-destructive `migrate:business-inspection` index script now registers supplier, purchase-order and stock-transfer models in addition to the existing business and repairer artifact models. The migration has not been executed because no MongoDB URI, MongoDB server, Docker or replica-set environment was available. The project uses MongoDB transactions for inventory movement, procurement receiving and transfers; these require a transaction-capable replica set.

Required staging work: apply indexes, inspect duplicate-key conflicts, test rollback, concurrent receipt/transfer, stock conservation (`quantity + inTransitQuantity`), idempotency, and migration recovery. PostgreSQL commercial mapping remains unchanged and was not re-certified in this phase.
