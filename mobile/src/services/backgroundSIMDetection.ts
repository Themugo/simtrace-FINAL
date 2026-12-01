/**
 * SIM change detection is intentionally unavailable in the Expo client.
 * No approved native SIM/ICCID provider is installed, and returning placeholder
 * identifiers would create false security alerts. Fail closed until a reviewed
 * provider and platform-specific permission model are implemented.
 */
export async function startBackgroundSIMDetection(_deviceId: string): Promise<void> {
  throw new Error("SIM_DETECTION_UNAVAILABLE: this build has no verified native SIM identity provider");
}

export async function stopBackgroundSIMDetection(): Promise<void> {
  // No task is registered by this implementation.
}

export async function isSIMDetectionRunning(): Promise<boolean> {
  return false;
}
