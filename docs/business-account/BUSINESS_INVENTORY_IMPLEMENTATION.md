# Business inventory implementation

Added organization/branch-scoped item catalogue and immutable stock movement ledger. Item fields include SKU, name, category, unit, on-hand quantity and reorder level. Movement API supports opening, received, issued, sale, repair consumption, return, adjustment and damaged stock. Each movement has a unique reference, idempotency key, actor, reason, signed delta and resulting balance. Stock changes run inside a MongoDB transaction and reject insufficient stock. This requires a MongoDB replica set or transaction-capable deployment.

Outstanding: suppliers, purchase orders, stock transfers, returns workflow UI, stock discrepancy review and concurrency integration tests. Do not run movement tests against a standalone MongoDB instance.
