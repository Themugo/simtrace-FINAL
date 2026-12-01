# Purchase orders and goods receiving

**Status: SOURCE IMPLEMENTED; RUNTIME UNVERIFIED.**

Added `BusinessPurchaseOrder` with organization, branch, supplier, item lines, integer minor-unit cost, currency, expected date, lifecycle state, maker/checker identity and receipt history. Added draft creation, submit, approve, staff-recorded sent state and partial/full receiving endpoints. Approval prevents the creator from approving their own order. Receiving validates item/branch/order quantities, uses MongoDB transaction sessions, updates the existing `BusinessInventoryItem.quantity`, and writes immutable `BusinessStockMovement` entries with idempotency keys. Rejected quantities are recorded against ordered quantities but are not added to stock.

The UI exposes supplier registration, draft creation, submit, approve, mark sent and receive outstanding. “Sent” is a staff-entered state and does not prove supplier acknowledgement. No replica-set integration or concurrency test ran.
