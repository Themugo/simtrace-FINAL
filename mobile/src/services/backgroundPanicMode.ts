/**
 * The legacy panic-mode worker posted raw IMEI/location data to an unmounted
 * legacy endpoint. It is disabled until a canonical authenticated emergency
 * workflow is mounted and independently tested. This avoids false assurances
 * that an alert or location update reached emergency responders.
 */
export async function activatePanicMode(_deviceId: string): Promise<void> {
  throw new Error("PANIC_WORKFLOW_UNAVAILABLE: the canonical emergency alert API is not mounted in this mobile build");
}

export async function deactivatePanicMode(): Promise<void> {
  throw new Error("PANIC_WORKFLOW_UNAVAILABLE: the canonical emergency alert API is not mounted in this mobile build");
}

export function isPanicModeActive(): boolean {
  return false;
}
