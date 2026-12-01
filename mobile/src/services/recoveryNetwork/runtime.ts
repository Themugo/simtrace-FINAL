/**
 * Production wiring for the recovery network: native beacon module, keystore storage, signed
 * API, location, connectivity, permissions and the periodic background task (drain + upload).
 *
 * Background work is best-effort: expo-background-fetch runs at intervals chosen by the OS
 * (≥15 min, often much longer, and never after the user force-quits on iOS).
 */
import { PermissionsAndroid, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import * as BackgroundFetch from "expo-background-fetch";
import CryptoJS from "crypto-js";
import nativeBeacon, { isAvailable as beaconModuleAvailable } from "../../../modules/simtrace-recovery-beacon";
import identityNative from "../../../modules/simtrace-installation-identity";
import { recoveryNetworkApi } from "../../api/recoveryNetwork";
import { loadInstallation } from "../installationIdentity";
import { assessCapabilities, type CapabilityReport } from "./capabilities";
import { ObservationQueue } from "./observationQueue";
import { createRecoveryNetworkService, type Position } from "./service";
import * as store from "./secureStorage";

export const RECOVERY_NETWORK_TASK = "simtrace-recovery-network-sync";

async function randomBytesB64Url(bytes: number): Promise<string> {
  if (!identityNative) throw new Error("Secure randomness needs the SIMTRACE app build.");
  return identityNative.randomNonce(bytes);
}

async function randomHex(bytes: number): Promise<string> {
  const b64 = (await randomBytesB64Url(bytes)).replace(/-/g, "+").replace(/_/g, "/");
  return CryptoJS.enc.Base64.parse(b64.padEnd(Math.ceil(b64.length / 4) * 4, "=")).toString(CryptoJS.enc.Hex).slice(0, bytes * 2);
}

let currentUserId: string | null = null;
export function setRecoveryNetworkUser(userId: string | null): void { currentUserId = userId; }

async function installation() {
  const userId = currentUserId ?? (await store.loadScanner())?.userId ?? null;
  return userId ? loadInstallation(userId) : null;
}

async function androidPermission(permission: string): Promise<boolean> {
  return PermissionsAndroid.check(permission as never).catch(() => false);
}

export async function platformCapabilities(): Promise<CapabilityReport> {
  const state = beaconModuleAvailable ? await nativeBeacon!.getState().catch(() => null) : null;
  const fg = await Location.getForegroundPermissionsAsync().catch(() => null);
  const bg = await Location.getBackgroundPermissionsAsync().catch(() => null);
  const android = Platform.OS === "android";
  const api = typeof Platform.Version === "number" ? Platform.Version : Number.parseInt(String(Platform.Version), 10);
  const iosAllowed = state?.authorization === "allowed";
  return assessCapabilities({
    platform: Platform.OS,
    osVersion: Number.isFinite(api) ? api : 0,
    nativeModule: beaconModuleAvailable && state != null,
    bluetoothOn: state?.bluetoothOn ?? false,
    advertiserHardware: state?.advertiserHardware ?? false,
    batteryOptimizationExempt: state?.batteryOptimizationExempt,
    permissions: {
      bluetoothScan: android ? (api >= 31 ? await androidPermission("android.permission.BLUETOOTH_SCAN") : true) : iosAllowed,
      bluetoothAdvertise: android ? (api >= 31 ? await androidPermission("android.permission.BLUETOOTH_ADVERTISE") : true) : iosAllowed,
      locationWhenInUse: fg?.granted === true,
      locationBackground: bg?.granted === true,
    },
  });
}

/** Asks only for what the chosen role needs; each request is preceded by in-app explanation. */
export async function requestRecoveryPermissions(role: "advertise" | "scan", background: boolean): Promise<void> {
  if (Platform.OS === "android") {
    const api = Number(Platform.Version);
    const wanted = api >= 31
      ? (role === "advertise" ? ["android.permission.BLUETOOTH_ADVERTISE", "android.permission.BLUETOOTH_CONNECT"] : ["android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"])
      : [];
    if (wanted.length) await PermissionsAndroid.requestMultiple(wanted as never[]);
  } else if (beaconModuleAvailable) {
    await nativeBeacon!.getState(); // creating the CoreBluetooth managers triggers the iOS prompt
  }
  if (role === "scan") {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (background && fg.granted) await Location.requestBackgroundPermissionsAsync().catch(() => undefined);
  }
}

async function lastPosition(): Promise<Position | null> {
  const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
  if (!permission?.granted) return null;
  const fix = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 2_000 }).catch(() => null);
  if (!fix) return null;
  return { latitude: fix.coords.latitude, longitude: fix.coords.longitude, accuracyM: fix.coords.accuracy ?? undefined, timestampMs: fix.timestamp, mocked: (fix as { mocked?: boolean }).mocked === true };
}

export const observationQueue = new ObservationQueue(store.encryptedQueueStorage(randomHex));

export const recoveryNetwork = createRecoveryNetworkService({
  now: () => Date.now(),
  randomRef: () => randomBytesB64Url(18),
  installation,
  capabilities: platformCapabilities,
  isOnline: async () => (await NetInfo.fetch()).isInternetReachable !== false,
  lastPosition,
  api: recoveryNetworkApi,
  native: beaconModuleAvailable ? nativeBeacon : null,
  store,
  queue: observationQueue,
  schedule: (callback, delayMs) => { const handle = setTimeout(callback, delayMs); return () => clearTimeout(handle); },
});

TaskManager.defineTask(RECOVERY_NETWORK_TASK, async () => {
  try {
    if (!(await store.loadScanner())) return BackgroundFetch.BackgroundFetchResult.NoData;
    const added = await recoveryNetwork.drainBackground();
    const outcome = await recoveryNetwork.flush();
    return added > 0 || outcome.kind === "uploaded" ? BackgroundFetch.BackgroundFetchResult.NewData : BackgroundFetch.BackgroundFetchResult.NoData;
  } catch {
    // Tokens, positions and identifiers are intentionally never logged.
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function registerRecoveryNetworkTask(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(RECOVERY_NETWORK_TASK)) return;
  await BackgroundFetch.registerTaskAsync(RECOVERY_NETWORK_TASK, { minimumInterval: 15 * 60, stopOnTerminate: false, startOnBoot: true });
}

export async function unregisterRecoveryNetworkTask(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(RECOVERY_NETWORK_TASK)) await BackgroundFetch.unregisterTaskAsync(RECOVERY_NETWORK_TASK);
}
