/**
 * Beacon rotation job: expires credentials past their lifetime or grace window and keeps the
 * token-resolution index current for every ACTIVE recovery case with network search enabled.
 * Index rows expire automatically (TTL), so devices that are not lost are never resolvable.
 */
import { expireCredentials, generateTokenIndexForCase } from "../services/deviceBeacon.service.js";
import type { RecoveryNetworkDeps } from "../services/recoveryNetwork/context.js";

export async function runBeaconRotation(deps: RecoveryNetworkDeps, maxCases = 1000) {
  const expiredCredentials = await expireCredentials(deps);
  const cases = await deps.cases.listActiveWithNetworkSearch(maxCases);
  let indexRows = 0;
  let failures = 0;
  for (const recoveryCase of cases) {
    try {
      indexRows += await generateTokenIndexForCase(deps, recoveryCase);
    } catch {
      failures += 1;
    }
  }
  return { expiredCredentials, casesIndexed: cases.length - failures, indexRows, failures };
}
