# Phase 4 Security Findings Register

| ID | Severity | Finding | Status / required action |
|---|---|---|---|
| F4-01 | High | Institutional route-level permission coverage has not been comprehensively tested | Open — route inventory and adversarial DB tests required |
| F4-02 | Critical | Production KMS/HSM provider not selected or integrated | Blocking — production signing disabled |
| F4-03 | High | mTLS verifier is not wired to an ingress enforcing client certificates | Open — configure ingress and test certificate lifecycle |
| F4-04 | High | Hardware attestation provider is unconfigured | Blocking trusted hardware enrollment |
| F4-05 | High | Outbox has no deployed durable worker or live transport | Blocking production event delivery |
| F4-06 | High | Authoritative legal/case source is not externally certified | Blocking legally authorized federated dispatch |
| F4-07 | High | Telecom and insurer sandbox access/approvals unavailable | Blocking partner production integrations |
| F4-08 | Critical | Authority Data Plane independent certification and written activation approval absent | Blocking law-enforcement operations |
| F4-09 | Medium | No live database, browser or full semantic build verification was possible | Open — run controlled CI and integration environment |

No claim is made that this register is an independent penetration-test report. It is an implementation-time release-risk register.
