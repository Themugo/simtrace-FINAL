# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Feasibility conclusion
A typed IMEI or one-time scan cannot prove that a device identifier was flashed or altered. The supplied mobile scanner does not read protected IMEI/serial hardware values. Generic browsers and ordinary mobile APIs do not provide universal protected-identifier access. iOS has particularly restrictive device identifier access; Android access is permission-, OS-, device- and distribution-policy-dependent. No authorized OEM/carrier contract or live provider result was established in this archive.

## Credible evidence sources
| Signal | What it can support | What it cannot prove alone |
|---|---|---|
| Two dated identifier observations tied to strong device evidence | Observed mismatch | Who changed it, when, intent or criminality |
| Authorized OEM diagnostic | Device-reported technical identity per provider | Universal authenticity unless attestation scope is documented |
| Authorized carrier response | Carrier's observed network identity | Physical device history outside provider coverage |
| Board replacement work order | Legitimate hardware replacement explanation | That all identity conflicts are resolved |
| Supported hardware attestation | Claims within attestation model | Human identity or theft intent |
| Repeated inspection mismatch | Pattern requiring review | Criminal guilt |

## Classifications
- `IDENTIFIER_MISMATCH_OBSERVED`: two validated observations conflict.
- `POSSIBLE_IDENTIFIER_REPROGRAMMING`: reviewer-approved hypothesis backed by technical evidence.
- `AUTHORIZED_BOARD_REPLACEMENT_RECORDED`: documented repair explanation.
- `PROVIDER_REPORTED_IDENTITY_CONFLICT`: provider response with contract/source/time.
- `UNVERIFIED_IDENTITY_CHANGE_CLAIM`: uncorroborated assertion.

Every result needs source, capture method, date, confidence basis, legitimate explanations, reviewer and limitation. No automated guilt score or automatic accusation. Existing Device DNA/fingerprint code must not be treated as proof of IMEI flashing; verify active route, provenance, reproducibility, false-positive rate and privacy basis before any reuse.
