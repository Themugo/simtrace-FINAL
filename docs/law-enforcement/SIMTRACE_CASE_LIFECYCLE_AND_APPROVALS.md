# Case Lifecycle and Approvals

Allowed transitions are enforced in the service, not the frontend. Case updates use optimistic `version` matching and MongoDB transactions to persist the case change and event together. Reopening requires a supervisory role. Case creation references an active, non-withdrawn, non-rejected LostDeviceReport. Duplicate source incident cases are rejected. Every transition requires a reason, expected version and idempotency key.
