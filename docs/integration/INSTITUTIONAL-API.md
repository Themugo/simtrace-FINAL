# Institutional API — SIMTRACE

All endpoints are mounted under `/api/institutional`, require Bearer authentication and a persisted SIMTRACE account. Administrative routes additionally enforce persisted `admin` or `super_admin` roles; production approval requires `super_admin`.

## Private evidence

- `POST /partners/:partnerId/evidence/upload-intent` — create an idempotent, short-lived private S3-compatible upload URL for an approved evidence MIME type and size.
- `POST /partners/:partnerId/evidence/:evidenceId/complete` — verify stored object size, MIME and SHA-256, then scan with the existing ClamAV adapter. Only clean evidence becomes attachable.
- `GET /partners/:partnerId/evidence` — list evidence metadata and scan state.
- `POST /partners/:partnerId/evidence/:evidenceId/download` — issue a 60-second signed download for clean evidence to institution owner/admin/compliance officer or SIMTRACE admin.
- `GET /admin/evidence/health` — storage/scanner readiness.
- `POST /admin/evidence/:evidenceId/rescan` — reverify and rescan eligible evidence.

Evidence references have the form `private://institutional-evidence/<evidence-id>`. Public URLs and arbitrary private reference strings are not accepted for agreement, verification, signature, legal authority, request-supporting or provider-production evidence.

## Partner lifecycle

- `GET /scopes` — capability catalogue.
- `GET /dashboard` — partner dashboard, agreement/request/grant data; admin view includes provider and pending legal authority records.
- `POST /partners` — create pending institutional application.
- `GET /partners` and `GET /partners/:partnerId` — accessible partner records and detail.
- `POST /partners/:partnerId/verification-evidence` — add private evidence reference.
- `POST /admin/partners/:partnerId/review` — independent verification decision.
- `PATCH /admin/partners/:partnerId/status` — activate, suspend or terminate; suspension revokes grants and cancels pending requests.

## Staff

- `GET /partners/:partnerId/staff` — current and pending staff.
- `POST /partners/:partnerId/staff` — invite an existing SIMTRACE user; invitation does not grant access until accepted.
- `GET /staff/invitations/mine` — current user's invitations.
- `POST /staff/:memberId/accept` — invitee accepts.
- `PATCH /partners/:partnerId/staff/:memberId` — authorized institution administrator changes role/status.

## Agreements and scopes

- `POST /partners/:partnerId/agreements` — create draft after institution verification.
- `POST /admin/agreements/:agreementId/transition` — move through allowed agreement states; activation requires executed evidence from both parties.
- `POST /admin/agreements/:agreementId/scopes` — grant catalogue scope against active agreement.
- `POST /scopes/:grantId/revoke` — revoke scope.

## Consent and legal authority

- `POST /partners/:partnerId/authorizations` — direct subject consent or reviewed legal/guardian/emergency authorization basis.
- `GET /authorizations/mine` — current subject's authorization history.
- `POST /authorizations/:authorizationId/revoke` — subject or authorized administrator revokes; pending/approved dependent requests are cancelled.
- `POST /partners/:partnerId/legal-authorities` — submit private evidence reference and authority metadata.
- `POST /admin/legal-authorities/:authorityId/review` — independent review; reviewer may mark confidentiality restriction.
- `GET /disclosures/mine` — non-confidential completed disclosures concerning the authenticated user.

## Access requests

- `POST /partners/:partnerId/requests/drafts` — save an unsubmitted request draft.
- `POST /partners/:partnerId/requests` — submit request; checks exact approved purpose, active scope, subject authorization/legal authority and daily request limit.
- `POST /requests/:requestId/submit` — submit a saved draft after revalidation.
- `POST /requests/:requestId/supplement` — respond to a request for additional information.
- `POST /requests/:requestId/cancel` — cancel a draft or pending/approved request.
- `GET /requests` — institution-scoped or admin request queue.
- `POST /admin/requests/:requestId/review` — maker-checker review.
- `POST /admin/requests/:requestId/execute` — execution-time reauthorization. Currently only `account.verify` is implemented, returning a boolean account match and no profile fields. Other scopes return a fail-closed error until certified handlers exist.
- `POST /admin/requests/:requestId/post-event-review` — independent post-event review for completed emergency requests; the reviewer must differ from the approver and executor.

## Telecom provider onboarding

- `POST /providers/seed-catalogue` — create Kenya onboarding tracker entries for Safaricom, Airtel and Telkom.
- `GET /providers` — admin provider list.
- `PATCH /admin/providers/:providerId/onboarding` — provider onboarding state, partner association and secret-reference configuration.
- `POST /admin/providers/:providerId/approve-production` — super-admin production approval, requiring a verified telecom institution and active telecom integration agreement.
- `POST /providers/:providerCode/webhooks/:eventType` — currently rejects with 501 until provider-specific signature verification is configured.

## Privacy and security incidents

- `POST /privacy/requests` — authenticated data subject submits an access, correction, deletion, portability, objection, restriction or privacy complaint case.
- `GET /privacy/requests/mine` — data subject sees their own privacy case history.
- `POST /privacy/requests/:caseId/supplement` — respond to an information request with private evidence references.
- `POST /privacy/requests/:caseId/cancel` — cancel a still-open privacy request.
- `GET /admin/compliance/cases` — admin review queue.
- `POST /admin/compliance/cases/:caseId/review` — independent triage/review.
- `POST /admin/compliance/cases/:caseId/resolve` — record resolution and private evidence reference; no destructive deletion is performed automatically.
- `POST /admin/security/incidents` — record a personal-data breach or security incident. For a personal-data breach, record whether SIMTRACE is the controller or processor; the system tracks the 72-hour controller / 48-hour processor statutory notification window from discovery but does not decide legal roles or submit an ODPC notice.
- `GET /admin/security/incidents` — incident response queue.
- `PATCH /admin/security/incidents/:incidentId` — record containment, escalation and regulatory notification assessment/evidence. The platform records the decision and evidence; it does not automatically submit a regulatory notice.

## Audit

- `GET /audit` — institutional audit events for admins.

Legal authority records are bound to a specific target user and an explicit authorized-scope list. Direct subject authorization defaults to a 90-day validity and cannot exceed 365 days; it cannot outlive its supporting legal authority. Private document references must use `private://` or `storage://` references. The API does not accept public URLs as agreement or legal-evidence references. Uploads reuse the existing private evidence storage and malware-scanning services; they do not create a second file store. Configure the backend `EVIDENCE_S3_*` variables, set `EVIDENCE_SCANNER_PROVIDER=clamav` with reachable `EVIDENCE_CLAMAV_HOST`/`EVIDENCE_CLAMAV_PORT`, and allow the deployed frontend origin to `PUT` only to the signed upload URL with the required `Content-Type` header. Never make the bucket public. The upload intent expires after five minutes; downloads are signed for 60 seconds. It does not store provider secret values.
