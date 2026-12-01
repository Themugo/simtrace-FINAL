// Consent-bound native location collection. No legacy IMEI-only location posts.
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import * as SecureStore from "expo-secure-store";
import apiClient from "../api/client";

const TASK = "simtrace-consented-location-task";
const SESSION_KEY = "simtrace_location_session";
const PENDING_STOP_KEY = "simtrace_location_pending_stop";
const SESSION_IDEMPOTENCY_KEY = "simtrace_location_session_idempotency";
type StoredSession = { sessionId: string; deviceId: string; expiresAt: string; backgroundAllowed: boolean };

function idempotencyKey() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
async function submitLocation(session: StoredSession, location: Location.LocationObject, method: "foreground" | "background") {
  if (Date.now() >= new Date(session.expiresAt).getTime()) throw new Error("Tracking session expired");
  try {
  await apiClient.post("/location/locations", {
    sessionId: session.sessionId,
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracyM: location.coords.accuracy ?? 100000,
    altitudeM: location.coords.altitude ?? undefined,
    heading: location.coords.heading ?? undefined,
    speedMps: location.coords.speed ?? undefined,
    capturedAt: new Date(location.timestamp).toISOString(),
    source: "os_location",
    collectionMethod: method,
    idempotencyKey: idempotencyKey(),
  });
  } catch (error: any) {
    if ([401, 403, 404].includes(error?.response?.status)) {
      await SecureStore.deleteItemAsync(SESSION_KEY);
      if (await TaskManager.isTaskRegisteredAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK).catch(() => undefined);
    }
    throw error;
  }
}
TaskManager.defineTask(TASK, async ({ data, error }) => {
  if (error || !data) return;
  try {
    const raw = await SecureStore.getItemAsync(SESSION_KEY);
    if (!raw) return;
    const session = JSON.parse(raw) as StoredSession;
    if (!session.backgroundAllowed || Date.now() >= new Date(session.expiresAt).getTime()) return;
    const locations = (data as { locations?: Location.LocationObject[] }).locations ?? [];
    for (const location of locations) await submitLocation(session, location, "background");
  } catch {
    // Location coordinates and tokens are intentionally never logged.
    await SecureStore.deleteItemAsync(SESSION_KEY).catch(() => undefined);
    if (await TaskManager.isTaskRegisteredAsync(TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(TASK).catch(() => undefined);
  }
});

class LocationTrackingService {
  private session: StoredSession | null = null;
  private foregroundSubscription: Location.LocationSubscription | null = null;

  async requestForegroundPermission(): Promise<boolean> {
    const status = await Location.requestForegroundPermissionsAsync();
    return status.granted;
  }

  async startTracking(deviceId: string, consentId: string, expiresAt: string, backgroundAllowed = false): Promise<boolean> {
    if (!deviceId || !consentId) throw new Error("An active consent reference is required before tracking.");
    await this.flushPendingStop();
    const foreground = await Location.requestForegroundPermissionsAsync();
    if (!foreground.granted) return false;

    let requestKey = await SecureStore.getItemAsync(SESSION_IDEMPOTENCY_KEY);
    if (!requestKey) {
      requestKey = idempotencyKey();
      await SecureStore.setItemAsync(SESSION_IDEMPOTENCY_KEY, requestKey);
    }
    const response = await apiClient.post("/location/sessions", {
      deviceId, consentId, expiresAt,
    }, { headers: { "Idempotency-Key": requestKey } });
    const sessionId = response.data?.session?.id;
    await SecureStore.deleteItemAsync(SESSION_IDEMPOTENCY_KEY);
    if (!sessionId || response.data?.session?.status !== "ACTIVE") throw new Error("The server did not issue an active tracking session.");
    const consentAllowsBackground = Array.isArray(response.data?.session?.scopes) && response.data.session.scopes.includes("background");
    const session: StoredSession = { sessionId, deviceId, expiresAt: response.data?.session?.expiresAt || expiresAt, backgroundAllowed: backgroundAllowed && consentAllowsBackground };
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
    this.session = session;

    try {
      if (backgroundAllowed && !consentAllowsBackground) throw new Error("This consent does not include background location sharing.");
      if (backgroundAllowed) {
        const background = await Location.requestBackgroundPermissionsAsync();
        if (!background.granted) throw new Error("Background permission was not granted by the operating system.");
      }
      if (backgroundAllowed) {
        await Location.startLocationUpdatesAsync(TASK, {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 30000,
          distanceInterval: 25,
          showsBackgroundLocationIndicator: true,
          pausesUpdatesAutomatically: true,
          foregroundService: {
            notificationTitle: "SIMTRACE location sharing is active",
            notificationBody: "Your location is being shared with the recipients you authorized.",
            killServiceOnDestroy: true,
          },
        });
      } else {
        const registered = await TaskManager.isTaskRegisteredAsync(TASK);
        if (registered) await Location.stopLocationUpdatesAsync(TASK);
        this.foregroundSubscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 30000, distanceInterval: 25 },
          location => { void submitLocation(session, location, "foreground").catch(() => { void this.stopTracking().catch(() => undefined); }); }
        );
      }
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      await submitLocation(session, current, "foreground");
      return true;
    } catch (error) {
      await this.stopTracking().catch(() => undefined);
      throw error;
    }
  }

  private async flushPendingStop(): Promise<void> {
    const pending = await SecureStore.getItemAsync(PENDING_STOP_KEY);
    if (!pending) return;
    await apiClient.post(`/location/sessions/${pending}/stop`, {});
    await SecureStore.deleteItemAsync(PENDING_STOP_KEY);
  }

  async stopTracking(): Promise<boolean> {
    const raw = await SecureStore.getItemAsync(SESSION_KEY);
    const session = raw ? JSON.parse(raw) as StoredSession : this.session;
    if (await TaskManager.isTaskRegisteredAsync(TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(TASK).catch(() => undefined);
    this.foregroundSubscription?.remove();
    this.foregroundSubscription = null;
    let serverStopConfirmed = true;
    if (session?.sessionId) {
      try {
        await apiClient.post(`/location/sessions/${session.sessionId}/stop`, {});
      } catch {
        serverStopConfirmed = false;
        await SecureStore.setItemAsync(PENDING_STOP_KEY, session.sessionId);
      }
    }
    await SecureStore.deleteItemAsync(SESSION_KEY);
    await SecureStore.deleteItemAsync(SESSION_IDEMPOTENCY_KEY);
    this.session = null;
    return serverStopConfirmed;
  }

  async getCurrentLocation(): Promise<Location.LocationObject | null> {
    const status = await Location.requestForegroundPermissionsAsync();
    if (!status.granted) return null;
    return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  }

  async getTrackingStatus(): Promise<{ isTracking: boolean; hasPermissions: boolean; sessionId: string | null }> {
    await this.flushPendingStop().catch(() => undefined);
    const raw = await SecureStore.getItemAsync(SESSION_KEY);
    const session = raw ? JSON.parse(raw) as StoredSession : null;
    const permission = await Location.getForegroundPermissionsAsync().catch(() => ({ granted: false } as any));
    let active = !!session && new Date(session.expiresAt).getTime() > Date.now();
    if (active && session) {
      try {
        const response = await apiClient.get(`/location/sessions/${session.sessionId}`);
        active = response.data?.session?.status === "ACTIVE";
      } catch { active = false; }
    }
    if (!active && session) {
      if (await TaskManager.isTaskRegisteredAsync(TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(TASK).catch(() => undefined);
      await SecureStore.deleteItemAsync(SESSION_KEY);
      this.foregroundSubscription?.remove();
      this.foregroundSubscription = null;
    }
    return { isTracking: active, hasPermissions: permission.granted, sessionId: active ? session!.sessionId : null };
  }

  isLocationTrackingActive() { return !!this.session; }
}

export const locationTrackingService = new LocationTrackingService();
export default locationTrackingService;
