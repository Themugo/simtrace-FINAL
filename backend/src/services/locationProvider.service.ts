export type LocationProviderState = "client_supported" | "not_configured" | "unavailable";

export interface LocationProviderAdapter {
  readonly id: string;
  readonly state: LocationProviderState;
  readonly capabilities: readonly string[];
  healthCheck(): Promise<{ healthy: boolean; detail: string }>;
}

/**
 * Provider contract for future integrations. This registry intentionally
 * contains no carrier/manufacturer credentials and never claims those
 * integrations are connected.
 */
const providerStatus = [
  { id: "native-device-location", state: "client_supported" as const, platform: "Expo Location", requiresDevicePermissions: true },
  { id: "carrier-location", state: "not_configured" as const, capability: "unavailable" },
  { id: "manufacturer-mdm", state: "not_configured" as const, capability: "unavailable" },
  { id: "third-party-geolocation", state: "not_configured" as const, capability: "unavailable" },
];

export function getLocationProviderStatus() {
  return providerStatus.map(provider => ({ ...provider }));
}
