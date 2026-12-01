# Stage 1 Threat Model and Access Matrix

## Assets
Institutional identity, personnel, station, command, case, incident, device enquiry, evidence, custody, audit, keys, backups and authentication material.

## Trust boundaries
1. Authority network and runtime.
2. Authority database.
3. Authority KMS/HSM.
4. Authority evidence and backup storage.
5. SIMTRACE provider runtime.
6. Public SIMTRACE application and marketplace.
7. External identity, notification and integration providers.

## Threat actors
- Compromised provider account.
- Malicious or compromised support operator.
- Compromised application dependency.
- Cross-tenant attacker.
- Stolen service credential.
- Misconfigured network or storage policy.
- Malicious deployment artifact.
- Insider with excessive authority privileges.
- Backup or telemetry exposure.

## Access matrix

| Principal | Authority records | Authority keys | Evidence binaries | Authority backups | Provider telemetry |
|---|---:|---:|---:|---:|---:|
| Authorized institutional officer | Purpose/role scoped | No direct key export | Purpose/role scoped | No | No |
| Authority database administrator | Database admin per policy | No automatic key admin | No automatic object admin | Per authority policy | No |
| Authority KMS administrator | No automatic record access | Key administration | No | Key recovery per policy | No |
| Authority backup operator | No routine plaintext access | Authority recovery process | Backup access per policy | Yes | No |
| SIMTRACE provider operator | **No** | **No** | **No** | **No** | Non-content only |
| Provider deployment pipeline | No | No | No | No | Deployment metadata only |

## Controls
- Separate credentials and identity providers.
- Network default deny.
- No provider database route or shared secret.
- No provider impersonation.
- Authority-managed key policy.
- Short-lived object access generated in authority runtime.
- Content-free telemetry schema and allowlist.
- Signed deployment artifacts and authority-approved release.
- Access review and audit under authority control.

## Residual risks
If SIMTRACE controls application source or deployment artifacts, malicious code could attempt to exfiltrate data when executed in the authority environment. Zero-access against privileged software supply-chain threats requires authority-controlled code review, signed release approval, reproducible builds where feasible, restricted egress, runtime policy, independent security review and potentially confidential computing. The current scaffold does not prove resistance to a malicious application update or privileged host administrator.
