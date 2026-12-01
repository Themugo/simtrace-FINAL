import { logger } from "../config/logger.js";
import { runBeaconRotation } from "../jobs/deviceBeaconRotation.job.js";
import { runDetectionProcessing } from "../jobs/deviceDetectionProcessing.job.js";
import { productionRecoveryNetworkDeps, recoveryKeyProviderConfigured } from "../services/recoveryNetwork/wiring.js";

let rotationTimer: NodeJS.Timeout | undefined;
let processingTimer: NodeJS.Timeout | undefined;

const run = (name: string, task: () => Promise<unknown>) => void task().then((result) => {
  logger.debug({ worker: name, result }, "Recovery network cycle complete");
}).catch((error) => {
  logger.error({ worker: name, error: String(error instanceof Error ? error.message : error) }, "Recovery network cycle failed");
});

/** Durable pollers over database state. Disabled (fail-closed) when the beacon key provider is not configured. */
export function startRecoveryNetworkWorker(): void {
  if (rotationTimer) return;
  if (!recoveryKeyProviderConfigured()) {
    logger.warn("Recovery network worker not started: RECOVERY_BEACON_KEK_FILE is not configured. Beacon resolution is disabled.");
    return;
  }
  const deps = productionRecoveryNetworkDeps();
  run("recovery-beacon-rotation", () => runBeaconRotation(deps));
  rotationTimer = setInterval(() => run("recovery-beacon-rotation", () => runBeaconRotation(deps)), 5 * 60_000);
  processingTimer = setInterval(() => run("recovery-detection-processing", () => runDetectionProcessing(deps)), 60_000);
  rotationTimer.unref();
  processingTimer.unref();
  logger.info("Recovery network beacon-rotation and detection-processing pollers started");
}

export function stopRecoveryNetworkWorker(): void {
  for (const timer of [rotationTimer, processingTimer]) if (timer) clearInterval(timer);
  rotationTimer = undefined;
  processingTimer = undefined;
}
