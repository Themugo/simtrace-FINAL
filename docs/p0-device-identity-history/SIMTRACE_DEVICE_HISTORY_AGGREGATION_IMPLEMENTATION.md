# Device History Aggregation Implementation

Status: repairer projection implemented; broader role projections incomplete.

Service: `backend/src/services/deviceHistory.service.ts`.

Sources currently projected: Device registration/status and ownership-history actions; LostDeviceReport submission/status/history/recovery events; DeviceDispute; BusinessInspection; RepairJob lifecycle events; identifier observations; and evidence for non-repairer callers. Each event carries a stable source-qualified event ID, source system, source record ID, occurrence time and visibility classification. Results are chronologically sorted and paginated. Repairer route is `GET /api/repairer/devices/:deviceId/history`, scoped to the selected organization and assigned branches for organization-owned inspections, repairs and observations. Owner names, contact data and location history are not projected.

Coverage deliberately reports `complete:false`; formal transfer records and authorized sightings are not yet projected. Repairer access is the only exposed role projection in this milestone. Owner, buyer, investigator, reviewer and Super Admin route projections remain incomplete.
