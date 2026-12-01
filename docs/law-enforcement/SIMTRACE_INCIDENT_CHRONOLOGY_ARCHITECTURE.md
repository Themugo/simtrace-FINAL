# Incident Chronology Architecture

The law-enforcement chronology is case-scoped and selects only limited fields from Device, LostDeviceReport, DeviceDispute and DeviceEvidence plus case workflow events. It does not call the broad generic history service. Events carry source model, source record ID, event time, verification label and a safe summary. Sorting is deterministic by event time then event ID. Coverage is explicitly partial; business inspections, repairs, owner identity and location are excluded.
