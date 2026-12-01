# SIMTRACE AI and Intelligence Governance

**Phase:** AI and Intelligence  
**Release mode:** Deterministic, source-grounded decision support  
**External AI processing:** Disabled by default and not activated in this release

## Trust model

The system distinguishes source records, deterministic derived observations, hypotheses, validated output and human review decisions. An analysis record does not change source records or grant authority. Human review decisions are persisted separately from the original execution and include a SHA-256 hash of the original output.

## Capabilities implemented

| Capability | Data boundary | Output boundary |
|---|---|---|
| Incident summary | Entity must belong to the authenticated organisation; events are queried only after entity scope is established | Timeline count, event types, severity labels, missing-history note |
| Device/event analysis | Same organisation-scoped entity and event boundary | Recorded event counts/types and source-severity distribution |
| Location summary | User must be an active recipient of unexpired `GRANTED` history consent for the device | Capture timestamps, reported accuracy and quality flags only; encrypted coordinates are not selected or decrypted |
| Evidence summary | Device must be owned by requester; evidence must be submitted by requester and be `available` | Evidence metadata and malware scan state only; original file is not opened or changed |
| Family safety summary | Active owner/guardian membership and explicit family safety permission required | Check-in and safeguarding status counts; report narratives are not supplied |
| Institutional request summary | Verified active partner and active institutional membership required | Request status/purpose/scope compared to active agreement-backed grants; no approval or execution |
| Operational summary | Authenticated organisation context and `VIEW_INTELLIGENCE` permission | Organisation-scoped alert counts only |

## Validation

`validateAIOutput` rejects missing source sets, malformed/empty observations, references outside the execution input set, and a small set of prohibited conclusive assertions (for example, claims that a record proves physical presence or guilt). Inferred observations produce `validated_with_warnings`. The engine does not calculate a calibrated probability; confidence is explicitly `not_applicable`.

## Risk and review

Organisation-scoped medium/high-risk outputs enter the independent review queue. The requester cannot review their own output. Review decisions are accept, reject, request more information or escalate; each requires notes. Decisions are recorded separately and the original output remains unchanged. Personal/family/evidence/location summaries are informational, are not eligible for autonomous action, and do not enter the organisation maker-checker queue in this release.

## External providers

No external AI provider is configured or called. The provider registry reports `SIMTRACE_RULE_ENGINE`, external processing disabled and external data transfer disallowed. Provider credentials, data processing agreements, approved categories, retention controls and independent adapter tests are release prerequisites before an external model may be enabled.

## Prohibited outcomes

AI does not establish identity, guilt, physical presence, forensic authenticity, legal authority or permission to disclose data. It cannot approve institutional access, activate tracking, lock devices, suspend accounts, send evidence to third parties or initiate emergency intervention.

## Audit and retention

Each execution and review writes an `AuditLog` record. Execution documents contain bounded structured summaries and source identifiers, not raw evidence or precise decrypted coordinates. Retention/deletion policy for AI-derived records must be aligned with the existing SIMTRACE retention and legal-hold framework before production use.
