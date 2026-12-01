export type PlatformModuleId =
  | "sentinel-core"
  | "sentinel-investigations"
  | "sentinel-evidence"
  | "simtrace-device-intelligence"
  | "simtrace-sim-telecom"
  | "simtrace-network-intelligence"
  | "simtrace-field-operations"
  | "intelligence-analytics"
  | "platform-admin"
  | "developer-platform";

export interface PlatformModule {
  id: PlatformModuleId;
  name: string;
  product: "Sentinel" | "SimTrace" | "Platform";
  status: "core" | "commercial" | "enterprise" | "future";
  description: string;
}

export const PLATFORM_MODULES: PlatformModule[] = [
  { id: "sentinel-core", name: "Sentinel Core", product: "Sentinel", status: "core", description: "Cases, investigations, review, reports and governance." },
  { id: "sentinel-investigations", name: "Sentinel Investigations", product: "Sentinel", status: "commercial", description: "Structured investigation and intelligence correlation." },
  { id: "sentinel-evidence", name: "Sentinel Evidence", product: "Sentinel", status: "commercial", description: "Evidence, provenance, custody and verification." },
  { id: "simtrace-device-intelligence", name: "SimTrace Device Intelligence", product: "SimTrace", status: "commercial", description: "Device identity, IMEI and authorized telemetry." },
  { id: "simtrace-sim-telecom", name: "SimTrace SIM & Telecom Intelligence", product: "SimTrace", status: "commercial", description: "SIM, subscriber and telecom intelligence." },
  { id: "simtrace-network-intelligence", name: "SimTrace Network Intelligence", product: "SimTrace", status: "enterprise", description: "Authorized network and location intelligence." },
  { id: "simtrace-field-operations", name: "SimTrace Field Operations", product: "SimTrace", status: "enterprise", description: "Controlled field tasks and evidence handoff." },
  { id: "intelligence-analytics", name: "Unified Intelligence Analytics", product: "Platform", status: "commercial", description: "Cross-module analytics and graph context." },
  { id: "platform-admin", name: "Platform Administration", product: "Platform", status: "core", description: "Organizations, RBAC, security and operations." },
  { id: "developer-platform", name: "Developer Platform", product: "Platform", status: "commercial", description: "Controlled APIs, webhooks and SDK access." },
];
