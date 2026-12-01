import { Dimensions, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

/** Only metadata exposed by the operating system to this app is collected. */
export interface DeviceInfoRecord {
  /** User-entered identifier; never read from the SIM/modem by this scanner. */
  imei: string;
  imei2?: string;
  /** User-entered identifier; not read from protected hardware APIs. */
  serialNumber: string;
  model: string;
  brand: string;
  osVersion: string;
  platform: string;
  macAddress?: string;
  /** Not generated: stable device fingerprinting is not performed by this scanner. */
  deviceDna: string;
  screenResolution: string;
  totalStorage: number;
  availableStorage: number;
  cpuInfo: string;
}

export class DeviceScanner {
  private static instance: DeviceScanner;
  private constructor() {}

  static getInstance(): DeviceScanner {
    if (!DeviceScanner.instance) DeviceScanner.instance = new DeviceScanner();
    return DeviceScanner.instance;
  }

  async scanDevice(): Promise<DeviceInfoRecord> {
    const { width, height } = Dimensions.get("screen");
    return {
      imei: "",
      imei2: undefined,
      serialNumber: "",
      model: String((Platform as any).constants?.Model || (Platform as any).constants?.model || "Not exposed by operating system"),
      brand: String((Platform as any).constants?.Manufacturer || (Platform as any).constants?.Brand || "Not exposed by operating system"),
      osVersion: String((Platform as any).constants?.Release || Platform.Version || "Unknown"),
      platform: Platform.OS,
      macAddress: undefined,
      deviceDna: "",
      screenResolution: `${Math.round(width)}x${Math.round(height)}`,
      totalStorage: 0,
      availableStorage: 0,
      cpuInfo: "Not exposed by operating system",
    };
  }

  async saveDeviceInfo(info: DeviceInfoRecord): Promise<void> {
    await SecureStore.setItemAsync("device_info", JSON.stringify(info));
  }

  async getSavedDeviceInfo(): Promise<DeviceInfoRecord | null> {
    try {
      const info = await SecureStore.getItemAsync("device_info");
      return info ? JSON.parse(info) as DeviceInfoRecord : null;
    } catch {
      return null;
    }
  }

  async clearDeviceInfo(): Promise<void> {
    await SecureStore.deleteItemAsync("device_info");
  }
}

export default DeviceScanner.getInstance();
