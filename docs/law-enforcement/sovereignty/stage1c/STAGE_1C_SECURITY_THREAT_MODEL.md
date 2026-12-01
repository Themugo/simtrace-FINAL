# Stage 1C Security Threat Model

Primary threats: provider credentials accidentally injected into authority runtime; provider software updates exfiltrating data; default-connection model imports; shared queue/log leakage; cross-database ObjectId misuse; evidence object-store credential sharing; backup/KMS administrative overlap; stale or revoked incident references; and migration/custody alteration. Mitigations are incomplete until infrastructure IAM, signed releases, restricted egress and independent tests are in place.
