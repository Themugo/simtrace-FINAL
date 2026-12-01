# Phase 4 Foundation Reconciliation

**Foundation:** `SIMTRACE-FEDERATED-OPERATIONS-PHASE3-PARTIAL-CHECKPOINT-20261130.zip`  
**Expected SHA-256:** `353c9feacd040b29f13d0481b98f0ad38ff32d6ce899720df371dcd56ebfb7af`  
**Verification:** SHA-256 matched; ZIP integrity passed; extracted source contains 2,418 files.

## Existing architecture retained

- Mongoose models remain canonical for institutional partners/members, federation participants, capability grants, detection resources, federation search and delivery.
- Institutional API remains mounted separately from the federation provider API.
- Authority Data Plane has its own server/application and its routes are not mounted into the provider API.
- Phase 3 already supplied KMS and transport interfaces, metadata models, tenant resolver, outbox primitive and planning-only search orchestration.
- Telecom and insurance workspaces remain preview/onboarding surfaces; no real operator or insurer credentials were present in the checkpoint.

## Phase 4 changes made

- Added organization-specific institutional role/permission policy and expanded institutional member roles.
- Applied role assignment and permission validation to invitation and staff-update paths.
- Bound invitation email to the existing SIMTRACE account email; acceptance remains bound to authenticated user ID and expiry.
- Tenant resolver now filters permissions through the role policy and rejects expired institutional verification.
- Added persisted-evidence search authorization resolver for consent and legal process; legal-process search requires an active assigned case.
- Search planner now requires an authoritative decision object and remains planning-only.
- Added mTLS peer-certificate fingerprint authentication for registered resources, participant/resource tenant binding and hardware-attestation expiry enforcement.
- Added a hardware-attestation verifier interface that fails closed until a provider is configured.
- Added raw-body HMAC webhook verification with timestamp tolerance and constant-time signature comparison.
- Improved outbox worker primitive with stale lease recovery, expiry handling and bounded exponential backoff with jitter.
- Added a Phase 4 static architecture and TypeScript syntax audit.

## Important gaps and source-level cautions

- Institutional route authorization is not yet proven comprehensively across every route. The new role policy is applied to staff role assignment, but a full route-by-route permission matrix and adversarial database tests remain necessary.
- Existing invitation records use account-bound invitations rather than the separate hashed-token invitation model. This is safe only while acceptance remains authenticated and user-ID bound; do not expose bearer invite links without a dedicated token lifecycle.
- Existing Mongoose models create indexes through Mongoose schema/index deployment. No standalone database migration framework or disposable PostgreSQL environment was present; this application foundation is MongoDB/Mongoose, not PostgreSQL.
- The new mTLS service is a verification primitive. It is not mounted into a production ingress or reverse-proxy client-certificate policy.
- No production KMS adapter was selected or configured. The KMS interface intentionally remains fail-closed.
- No real queue broker, worker deployment, outbound participant endpoint or operational secret manager was available.
- Consent/legal authority lookup uses existing institutional records; authoritative case-assignment proof is constrained to the existing LostDeviceReport assigned reviewer field. This is not a substitute for an external government case-management integration.

## Implementation order

1. Finish Gate A with full route permission coverage and live database adversarial tests.
2. Select and provision a KMS/HSM provider, then implement and test its adapter.
3. Integrate mTLS at ingress and a platform-specific attestation verifier.
4. Deploy a durable worker and authenticated transport with webhook receiver integration.
5. Integrate authoritative consent/legal/case systems and policy decisions.
6. Complete real telecom and insurance partner onboarding and sandbox tests.
7. Obtain independent Authority Data Plane certification and written activation approval.
