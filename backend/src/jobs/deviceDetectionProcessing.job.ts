/**
 * Detection processing job: retries observations left pending, expires lapsed scanner
 * registrations, and applies evidence retention (never touching active cases or legal holds).
 */
import { processPendingObservations } from "../services/deviceDetectionMatching.service.js";
import { expireScanners } from "../services/detectionScanner.service.js";
import { purgeExpiredEvidence } from "../services/recoverySighting.service.js";
import type { RecoveryNetworkDeps } from "../services/recoveryNetwork/context.js";

export async function runDetectionProcessing(deps: RecoveryNetworkDeps) {
  const reprocessed = await processPendingObservations(deps);
  const expiredScanners = await expireScanners(deps);
  const retention = await purgeExpiredEvidence(deps);
  return { reprocessed, expiredScanners, retention };
}
