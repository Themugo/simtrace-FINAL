/**
 * Workstream B — signed request verification for recovery-network clients.
 *
 * Every scanner upload and beacon-provisioning call is an ES256-signed installation request
 * (SIMTRACE-REQ-V1: method, path, installation, key, timestamp, nonce, SHA-256 body digest),
 * verified by the enrollment installation verifier, which enforces:
 *   - registered, active, non-revoked installation and active key,
 *   - account binding (an installation presented by another account is rejected),
 *   - timestamp window and single-use nonces (replay protection),
 *   - App Attest assertions for attested iOS installations.
 * Integrity is DERIVED here (signed request + verified platform attestation), never read from
 * the request body.
 */
import { assertInstallationUnrestricted, verifySignedRequest } from "./enrollment/installations.js";
import type { InstallationDoc } from "./enrollment/types.js";
import type { RecoveryNetworkDeps } from "./recoveryNetwork/context.js";
import type { ScannerDoc } from "./recoveryNetwork/types.js";
import { requireActiveScanner } from "./detectionScanner.service.js";

export interface SignedHeaders {
  installationId?: string; keyId?: string; timestamp?: string; nonce?: string; signature?: string; appAssertion?: string;
}

export interface SignedCall {
  method: string;
  path: string;
  body?: Buffer;
  headers: SignedHeaders;
  authenticatedUserId: string;
}

export async function verifyInstallationCall(deps: RecoveryNetworkDeps, call: SignedCall, options: { sensitive?: boolean } = {}): Promise<InstallationDoc> {
  const installation = await verifySignedRequest(deps.enrollment(), call);
  if (options.sensitive) assertInstallationUnrestricted(installation);
  return installation;
}

/** True when the installation holds a currently valid, verified platform attestation. */
export async function installationIntegrityVerified(deps: RecoveryNetworkDeps, installation: InstallationDoc): Promise<boolean> {
  const now = deps.clock();
  const attestation = await deps.enrollment().attestations.findOne({
    installationId: installation._id,
    outcome: "verified",
    $or: [{ expiresAt: { $gt: now } }, { expiresAt: { $exists: false } }],
  });
  return Boolean(attestation);
}

export interface VerifiedScannerCall {
  installation: InstallationDoc;
  scanner: ScannerDoc;
  integrityVerified: boolean;
}

export async function verifyScannerCall(deps: RecoveryNetworkDeps, call: SignedCall, scannerId: string): Promise<VerifiedScannerCall> {
  const installation = await verifyInstallationCall(deps, call, { sensitive: true });
  const scanner = await requireActiveScanner(deps, scannerId, installation);
  return { installation, scanner, integrityVerified: await installationIntegrityVerified(deps, installation) };
}
