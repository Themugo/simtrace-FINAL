/**
 * Recovery case lifecycle hooks from the canonical recovery routes into the recovery network.
 * Hooks are best-effort and idempotent: if the key provider or database is briefly unavailable,
 * the beacon-rotation and detection-processing jobs converge the state on their next run.
 */
import { logger } from "../../config/logger.js";
import { generateTokenIndexForCase } from "../deviceBeacon.service.js";
import { onRecoveryCaseClosed } from "../recoverySighting.service.js";
import type { RecoveryNetworkDeps } from "./context.js";
import { productionRecoveryNetworkDeps } from "./wiring.js";

export async function recoveryCaseActivated(caseId: string, deps: RecoveryNetworkDeps = productionRecoveryNetworkDeps()): Promise<void> {
  try {
    const recoveryCase = await deps.cases.getById(caseId);
    if (recoveryCase?.networkSearchEnabled) await generateTokenIndexForCase(deps, recoveryCase);
  } catch (error) {
    logger.warn(`[recovery] beacon index generation deferred for case ${caseId}: ${(error as Error).message}`);
  }
}

export async function recoveryCaseClosed(caseId: string, closedAt: Date, deps: RecoveryNetworkDeps = productionRecoveryNetworkDeps()): Promise<void> {
  try {
    await onRecoveryCaseClosed(deps, caseId, closedAt);
  } catch (error) {
    logger.error(`[recovery] closing network search failed for case ${caseId}: ${(error as Error).message}`);
  }
}
