/**
 * Honest capability assessment for the recovery network on this phone (pure).
 *
 * Inputs are facts reported by the OS and the native beacon module; the output is what the
 * app tells the user and what it declares to the server as `backgroundCapability`. Nothing
 * here promises detection: it only states what the platform allows.
 */
export type Level = "supported" | "foreground_only" | "restricted_by_platform" | "permission_required" | "bluetooth_off" | "unsupported";

export interface PlatformFacts {
  platform: "android" | "ios" | "web" | string;
  /** Android API level, or iOS major version. */
  osVersion: number;
  nativeModule: boolean;
  bluetoothOn: boolean;
  /** Android: BluetoothLeAdvertiser exists and multiple advertisement is supported. */
  advertiserHardware: boolean;
  permissions: {
    bluetoothScan: boolean;
    bluetoothAdvertise: boolean;
    locationWhenInUse: boolean;
    locationBackground: boolean;
  };
  /** Android: app is exempt from battery optimisation (Doze). Unknown on iOS. */
  batteryOptimizationExempt?: boolean;
}

export interface CapabilityReport {
  advertise: Level;
  scanForeground: Level;
  scanBackground: Level;
  attachLocation: Level;
  /** Value sent to the server when registering as a scanner. */
  declaredBackgroundCapability: "supported" | "restricted_by_platform" | "unsupported" | "unknown";
  notes: string[];
}

export function assessCapabilities(f: PlatformFacts): CapabilityReport {
  const notes: string[] = [];
  if (f.platform !== "android" && f.platform !== "ios") {
    return { advertise: "unsupported", scanForeground: "unsupported", scanBackground: "unsupported", attachLocation: "unsupported", declaredBackgroundCapability: "unsupported", notes: ["Bluetooth recovery beacons need the SIMTRACE app on Android or iPhone."] };
  }
  if (!f.nativeModule) {
    return { advertise: "unsupported", scanForeground: "unsupported", scanBackground: "unsupported", attachLocation: "unsupported", declaredBackgroundCapability: "unknown", notes: ["This build of the app does not include the Bluetooth recovery module (for example Expo Go). Install the SIMTRACE app from the store."] };
  }
  const bt = (level: Level): Level => (f.bluetoothOn ? level : "bluetooth_off");

  let advertise: Level;
  let scanForeground: Level;
  let scanBackground: Level;
  if (f.platform === "android") {
    // API 31+: BLUETOOTH_SCAN (declared without neverForLocation, so location is also required).
    // API ≤30: scanning needs location permission.
    const scanPermission = f.osVersion >= 31 ? f.permissions.bluetoothScan && f.permissions.locationWhenInUse : f.permissions.locationWhenInUse;
    const advertisePermission = f.osVersion >= 31 ? f.permissions.bluetoothAdvertise : true;
    advertise = !f.advertiserHardware ? "unsupported" : !advertisePermission ? "permission_required" : bt("supported");
    scanForeground = scanPermission ? bt("supported") : "permission_required";
    scanBackground = !scanPermission ? "permission_required" : bt(f.batteryOptimizationExempt === false ? "restricted_by_platform" : "supported");
    if (f.batteryOptimizationExempt === false) notes.push("Battery optimisation may pause background scanning. You can exempt SIMTRACE in the phone's battery settings.");
    notes.push("Some manufacturers stop background apps aggressively; background detection is best-effort.");
    if (!f.advertiserHardware) notes.push("This phone's Bluetooth hardware cannot advertise. It can still report its own location if you allow it.");
  } else {
    // iOS: advertising is foreground-only and fits one 128-bit UUID (compact form). Background
    // scanning works only for the fixed marker UUID, with long and variable delays.
    advertise = f.permissions.bluetoothAdvertise ? bt("foreground_only") : "permission_required";
    scanForeground = f.permissions.bluetoothScan ? bt("supported") : "permission_required";
    scanBackground = f.permissions.bluetoothScan ? bt("restricted_by_platform") : "permission_required";
    notes.push("iPhones advertise the recovery beacon only while the SIMTRACE app is open. A missing iPhone is found mainly through its own location reports.");
    notes.push("iOS limits background Bluetooth scanning; detections may be delayed or missed.");
  }

  const attachLocation: Level = !f.permissions.locationWhenInUse ? "permission_required" : f.permissions.locationBackground ? "supported" : "foreground_only";
  if (attachLocation === "foreground_only") notes.push("Without background location, detections made in the background are uploaded without your phone's position.");

  const declaredBackgroundCapability = scanBackground === "supported" ? "supported"
    : scanBackground === "restricted_by_platform" || scanBackground === "bluetooth_off" ? "restricted_by_platform"
      : scanBackground === "unsupported" ? "unsupported" : "unknown";
  return { advertise, scanForeground, scanBackground, attachLocation, declaredBackgroundCapability, notes };
}
