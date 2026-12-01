# Phase 3 Source and Gap Audit

**Source:** `SIMTRACE-FEDERATED-OPERATIONS-PHASE2-PARTIAL-CHECKPOINT-20261130.zip`  
**Verified SHA-256:** `e2b1e4363640dcde8baf31eb12f3bf9933d3def2dbb22ed49c15cb8b9a516149`  
**Archive:** 2,813 entries; ZIP integrity passed.

## Findings

| Area | Phase 2 state | Phase 3 action / state |
|---|---|---|
| Institutional organization lifecycle | Existing InstitutionalPartner governance | Reused; organization-specific IAM still requires end-to-end verification |
| Staff invitations | Existing institutional staff invitation/acceptance routes, expiry and audit | Retained; additional federation invitation metadata model added; token delivery and invitation hash workflow not wired end-to-end |
| Tenant access | Existing `memberPartner` and membership checks in institutional routes | Added reusable fail-closed persisted tenant resolver; cross-tenant integration proof not run |
| Signing keys | Participant-supplied Ed25519 public keys; development helper | Added external KMS/HSM provider contract and fail-closed unconfigured adapter; no provider-specific production adapter |
| Detection resources | Owner resource registration; institutional resource onboarding incomplete | Added service-identity/attestation metadata model; issuance and runtime authentication not wired |
| Event delivery | Signed ingress and retry metadata only | Added durable outbox model and atomic lease/retry service; real HTTP adapter, worker process and endpoint registry remain unconfigured |
| Search | Owner intake remains pending review | Added fail-closed capability discovery/planning service; dispatch deliberately disabled pending certified transport and legal review integration |
| Telecom portal | Preview-only | Preserved preview; no live operator integration |
| Insurance portal | Preview-only | Preserved preview; no live insurer integration |
| Law enforcement | Separate Authority Data Plane and preview UI | No operational route added; authority certification remains a hard gate |

## Architecture boundaries verified by inspection

- Active provider API uses `backend/src/routes/index.ts`.
- Federation API is mounted separately at `/federation`.
- Legacy law-enforcement routes are not mounted in the provider route index.
- Authority server remains a separate runtime.
- Existing canonical Device, LostDeviceReport and DeviceDetectionObservation models are reused.

## Classification

Implemented in source: Phase 3 metadata models, KMS provider boundary, tenant resolver, outbox lease/retry service, search participant planning service and static architecture audit.  
Partially implemented: invitation lifecycle integration, resource authentication, event transport, search workflow and participant portals.  
External blockers: production KMS/HSM credentials and adapter, operator APIs/contracts, insurer integration, scanner hardware/attestation, production webhook endpoints and Authority Data Plane certification.
