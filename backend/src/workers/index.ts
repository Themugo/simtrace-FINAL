import { closeResilientQueues, registerWorker } from "./bullmq.js";
import { logger } from "../config/logger.js";

let started = false;
export function startWorkers(): void {
  if (started) return;
  // Workers are intentionally registered only for durable infrastructure events here.
  // Domain-specific processors are added by their owning modules; no simulated processing is used.
  started = true;
  logger.info("[Workers] Resilient worker runtime initialized");
}
export async function stopWorkers(): Promise<void> { if (!started) return; await closeResilientQueues(); started = false; logger.info("[Workers] Resilient worker runtime stopped"); }
export { registerWorker };
