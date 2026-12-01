# Incident and Inspection Chronology Implementation

Status: source implementation added; integration tests pending.

When an inspection is verified against a canonical Device, the backend reads all associated LostDeviceReport records and stores a time-specific, privacy-filtered `incidentSnapshot` on the BusinessInspection. It retains report reference, classification, status/active state at inspection time, submission/update timestamps, status history and recovery event summaries. It does not include reporter/owner identity, narrative notes or location data. An active report can override an otherwise no-adverse Device result to a lost/stolen warning, with cautious wording. Later recovery/correction does not rewrite prior inspection snapshots.
