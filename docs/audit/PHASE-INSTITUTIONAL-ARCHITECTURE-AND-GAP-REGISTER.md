# Institutional & Telecom Phase — Architecture Map and Gap Register

## Active architecture map

```text
Authenticated SIMTRACE user / institutional staff
                    |
       Express authenticate + persisted account
                    |
          /api/institutional router
                    |
  +-----------------+------------------+
  |                 |                  |
Partner & staff   Agreement &       Access request /
verification      scope grant        legal authority
  |                 |                  |
  +----------- centralized rechecks --+
                    |
     Subject authorization OR verified legal basis
                    |
       Execution-time partner/agreement/scope check
                    |
       +------------+---------------------+
       |                                  |
Minimal internal handler           Provider adapter contract
(account.verify only)               (fail-closed until approved)
       |                                  |
Disclosure record / audit / existing durable notification outbox
                    |
   Institutional portal / Governance console / User transparency
```

The existing family-safety consent and membership path remains separate. The institutional authorization record is not a substitute for `FamilyConsent`, `LocationConsent`, or guardian review.

## Baseline inventory and classification

| Existing capability | Finding | Treatment |
|---|---|---|
| Persisted account authentication | Implemented in active modular backend | Reused |
| Server-derived role authorization | Implemented | Reused |
| Organization/telecom legacy Mongoose models | Present in older backend layer; tenant/product metadata, not an agreement/legal authorization model | Preserved; not reused as authorization source |
| Legacy partner UI and `/api/partner/*` client calls | UI exists; active modular route registry did not mount matching partner routes | Preserved as legacy; new governed routes added |
| Family consent, guardian/dependent review | Implemented in Phase 7 | Kept separate |
| Durable notification outbox and worker | Implemented in Phase 6/9 foundation | Reused and extended with institutional event category |
| Audit log | Existing audit model | Reused alongside institutional event detail records |
| Provider API credentials / contracts | Not present in supplied foundation | Not invented; provider onboarding gate added |
| Institutional agreement lifecycle | Missing from active API | Built |
| Legal authority verification | Missing from active API | Built as human-review workflow |
| Granular agreement-backed scope grants | Missing from active API | Built |
| Institutional request/disclosure lifecycle | Missing from active API | Built; one minimal handler enabled |
| Institutional portal/governance console | Existing pages were partner-oriented, not end-to-end governed workflows | New API-connected pages added |
| Privacy request and security incident case management | No integrated institutional privacy/breach case workflow in active API | Tracked case lifecycle, independent review, resolution evidence and incident response status added |

## Duplicate implementation risks avoided

- No new user or family account model.
- No second notification outbox.
- No second general audit log; detailed institutional events also write to the existing `AuditLog`.
- No family-consent reuse for institutional data sharing.
- No new document storage engine; evidence fields require references to private storage.
- No new telecom credentials vault; only secret references are recorded.

## Security gaps addressed

- Deny-by-default institution and agreement state.
- Verification evidence does not itself activate a partner.
- Agreement activation requires execution/signature evidence and effective dates.
- Scope grants require an active agreement and catalogue scope.
- Direct consent can only be granted by the authenticated subject for their own user ID.
- Guardian/legal/emergency authorization bases require independently reviewed authority evidence.
- Maker-checker controls for institutional verification, agreement activation, legal authority review, request review and provider production approval.
- Revocation/expiry/suspension blocks future execution and cancels pending/approved requests where applicable.
- Staff invitations require an existing SIMTRACE account and invitee acceptance; invitations expire.
- Suspended/removed staff cannot fall back to stale legacy membership arrays.
- Provider callbacks fail closed until a provider-specific signature adapter is configured.
- Scope response fields are allowlisted; only `account_exists` is currently disclosed.

## Remaining gaps / external dependencies

| Gap | Why not completed in source | Release gate |
|---|---|---|
| Real telecom subscriber/device API adapter | Public sources reviewed do not establish entitlement to subscriber location, call/SMS or SIM registration data | Provider product documentation, written agreement, legal review, credentials, sandbox tests |
| Signed provider webhook handler | Provider-specific signature formats/secrets are not supplied | Implement adapter `verifyWebhook`, replay store, signature tests, provider sandbox validation |
| Additional internal disclosure handlers | No field-level source policy and business approval for these data domains | Separate capability design and privacy/security review per scope |
| Private evidence upload/download | Upload-intent, direct private upload, integrity checks, ClamAV scanning, clean-only references and signed download are implemented using the existing evidence storage service | Configure S3-compatible storage, browser CORS and ClamAV; run real upload/download/rescan certification. Evidence retention/deletion automation remains a separate policy task |
| Kenyan legal templates and lawful basis matrix | Requires qualified counsel and data controller/processor role determination | Kenyan legal review and approved templates |
| Actual data-subject request fulfilment | Case workflow is present, but data export/correction/deletion requires data-domain-specific execution and retention review | Wire each request type to approved data operations and verify evidence before marking fulfilled |
| Regulatory breach notification | Incident tracker records assessment and evidence; it does not submit ODPC notices or decide legal deadlines | Counsel/DPO review, approved reporting channel and notification evidence |
| Production activation | No provider contracts or provider-specific adapters/approval evidence in the archive; production status is blocked while adapter registry returns unconfigured | Obtain provider contract, implement and certify the provider adapter/webhook verifier, then separate super-admin approval and activation |
| Browser/E2E certification | Runtime dependencies and browser environment unavailable in this execution | Run project CI and browser suite in Node 20 + MongoDB environment |

## Scope catalogue

| Scope | Subject authorization | Handler status |
|---|---:|---|
| `account.verify` | Required unless independently verified legal authority applies | Minimal internal handler implemented |
| `device.identifier.verify` | Required unless independently verified legal authority applies | Fail-closed pending certified source/handler |
| `safeguarding.report.submit` | Not required to submit a concern | Workflow scope catalogued; no case-management handler wired here |
| `safeguarding.case.status` | Required unless independently verified legal authority applies | Fail-closed pending case mapping and handler |
| `notification.send` | Required | Fail-closed pending approved notification recipient/purpose workflow |

Scope catalogue entries do not imply that the underlying telecom data or operational service exists.
