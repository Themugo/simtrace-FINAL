# SIMTRACE Phase 9 — Event Catalogue

Each outbox event carries `eventId`, `eventType`, `version`, `source`, `severity`, recipient IDs, safe title/message, notification type, creation time, retry status and optional acknowledgement/escalation policy.

| Event type | Source | Severity | Current integration |
|---|---|---:|---|
| `recovery.case_update` | Recovery routes | info/warning/error | Wired for existing recovery notifications |
| `recovery.review_required` | Recovery routes | error | Wired; authorized admin recipients resolved server-side |
| `device.dispute_opened` | Device routes | critical | Wired; owner and reporter, acknowledgement + admin escalation |
| `device.dispute_resolved` | Device routes | error | Wired; owner and reporter |
| `evidence.submitted` | Evidence custody | info | Wired when custody action is appended |
| `evidence.integrity_failed` | Evidence custody | critical | Wired; actor, device owner and admin recipients |
| `evidence.scan_infected` | Evidence custody | critical | Wired; actor/device owner/admins when actor identity is a user |
| `evidence.scan_unavailable` | Evidence custody | warning | Wired; actor/device owner where resolvable |
| `evidence.legal_hold_applied` | Evidence custody | info | Wired |
| `evidence.legal_hold_released` | Evidence custody | info | Wired |
| `evidence.exported` | Evidence custody | info | Wired |
| `notification.escalation` | Notification worker | critical | Wired; admin/super-admin recipients |

The broader Phase 9 catalogue (registration, verification, password changes, device registration, tracking permission changes, location events, evidence manifest signing, retention, service degradation, provider outage and scheduled reports) remains a future integration gap unless explicitly listed above. Existing event declarations are not proof that those events currently emit notifications.

Sensitive authentication material, evidence content, raw location history and provider credentials must not be copied into notification content.
