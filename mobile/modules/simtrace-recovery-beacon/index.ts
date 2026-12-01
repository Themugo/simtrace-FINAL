/**
 * JS surface of the SIMTRACE recovery beacon native module. Requires an EAS development or
 * production build. In Expo Go the module is absent: `isAvailable` is false and the app reports
 * the recovery network as unavailable on this phone instead of pretending to scan.
 */
import { EventEmitter, requireOptionalNativeModule, type Subscription } from "expo-modules-core";

export interface RawBeaconEvent {
  serviceUuids: string[];
  localName?: string | null;
  rssi: number;
  timestampMs: number;
}

export interface NativeBeaconState {
  bluetoothOn: boolean;
  advertiserHardware: boolean;
  apiLevel?: number;
  batteryOptimizationExempt?: boolean;
  authorization?: "allowed" | "denied" | "restricted" | "not_determined";
  backgroundScanActive: boolean;
}

interface NativeBeacon {
  platform: "android" | "ios";
  markerServiceUuid: string;
  getState(): Promise<NativeBeaconState>;
  startAdvertising(tokenUuid: string): Promise<unknown>;
  stopAdvertising(): Promise<unknown>;
  startForegroundScan(): Promise<unknown>;
  stopForegroundScan(): Promise<unknown>;
  startBackgroundScan(): Promise<unknown>;
  stopBackgroundScan(): Promise<unknown>;
  drainBackgroundResults(): Promise<RawBeaconEvent[]>;
  clearBackgroundResults(): Promise<unknown>;
}

const native = requireOptionalNativeModule<NativeBeacon>("SimtraceRecoveryBeacon");
const emitter = native ? new EventEmitter(native as never) : null;

export const isAvailable = native != null;
export default native;

export function addBeaconListener(listener: (event: RawBeaconEvent) => void): Subscription | null {
  return emitter ? emitter.addListener<RawBeaconEvent>("onBeacon", listener) : null;
}

export function addAdvertisingErrorListener(listener: (event: { code?: number; message?: string }) => void): Subscription | null {
  return emitter ? emitter.addListener("onAdvertisingError", listener) : null;
}
