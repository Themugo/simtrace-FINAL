/**
 * Legacy IMEI-only background tracking is retired. All location collection must
 * use locationTrackingService, which obtains an authenticated, scoped, expiring
 * server session tied to an explicit consent record.
 */
import locationTrackingService from "./locationTracking";

export type AuthorizedBackgroundLocationSession = {
  deviceId: string;
  consentId: string;
  expiresAt: string;
  backgroundAllowed: boolean;
};

export async function startBackgroundLocationTracking(session: AuthorizedBackgroundLocationSession): Promise<void> {
  if (!session?.deviceId || !session.consentId || !session.expiresAt || session.backgroundAllowed !== true) {
    throw new Error("LOCATION_AUTHORIZATION_REQUIRED: an active consent record and explicit background scope are required");
  }
  const started = await locationTrackingService.startTracking(
    session.deviceId,
    session.consentId,
    session.expiresAt,
    true,
  );
  if (!started) throw new Error("BACKGROUND_LOCATION_PERMISSION_DENIED");
}

export async function stopBackgroundLocationTracking(): Promise<void> {
  await locationTrackingService.stopTracking();
}

export async function isBackgroundLocationRunning(): Promise<boolean> {
  const status = await locationTrackingService.getTrackingStatus();
  return status.isTracking;
}
