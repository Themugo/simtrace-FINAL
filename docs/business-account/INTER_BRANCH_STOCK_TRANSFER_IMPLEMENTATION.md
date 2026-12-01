# Inter-branch stock transfers

**Status: SOURCE IMPLEMENTED; RUNTIME UNVERIFIED.**

Added `BusinessStockTransfer` with source/destination branches, lines, lifecycle, maker/checker and idempotency. Endpoints cover draft, submit, approve, dispatch, receive and listing. Dispatch and receipt use MongoDB transactions. Dispatch atomically decrements source quantity and increments `inTransitQuantity`; receipt decrements the in-transit balance, increments the existing destination inventory item matching the SKU, and writes paired transfer-out/transfer-in movement records. Destination SKU inventory must already exist. Receipt accepts an idempotency key. This keeps dispatched quantities accounted for while in transit.

No replica-set execution, concurrency, rollback, duplicate-replay or reconciliation test ran. UI exposes create, submit, approve, dispatch and receive-outstanding actions; it does not yet provide a discrepancy workflow or per-line partial receipt editor.
