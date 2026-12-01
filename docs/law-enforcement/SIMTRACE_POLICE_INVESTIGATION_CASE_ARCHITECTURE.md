# Police Investigation Case Architecture

`PoliceInvestigationCase` references one existing `LostDeviceReport` and its canonical `Device`. It stores workflow metadata only. It does not duplicate owner identity, report narrative, device history or evidence binaries. `PoliceInvestigationEvent` stores append-only case workflow events and idempotency keys. Unique authority/source-incident and authority/idempotency indexes prevent duplicate case creation and event replay.
