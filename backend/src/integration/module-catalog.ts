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

export type ModuleStatus = "core" | "commercial" | "enterprise" | "future";

export interface PlatformModuleDefinition {
  id: PlatformModuleId;
  name: string;
  product: "Sentinel" | "SimTrace" | "Platform";
  status: ModuleStatus;
  description: string;
  capabilities: string[];
  dependencies: PlatformModuleId[];
  entitlementKey: string;
}

export const PLATFORM_MODULES: readonly PlatformModuleDefinition[] = [
  {
    id: "sentinel-core",
    name: "Sentinel Core",
    product: "Sentinel",
    status: "core",
    description: "Case, investigation, review, reporting and governance workspace.",
    capabilities: ["cases", "investigations", "review", "reports", "audit"],
    dependencies: [],
    entitlementKey: "sentinel.core",
  },
  {
    id: "sentinel-investigations",
    name: "Sentinel Investigations",
    product: "Sentinel",
    status: "commercial",
    description: "Structured investigation workflows and intelligence correlation.",
    capabilities: ["investigation-workflows", "correlation", "collaboration"],
    dependencies: ["sentinel-core"],
    entitlementKey: "sentinel.investigations",
  },
  {
    id: "sentinel-evidence",
    name: "Sentinel Evidence",
    product: "Sentinel",
    status: "commercial",
    description: "Evidence intake, provenance, custody, review and controlled export.",
    capabilities: ["evidence", "provenance", "chain-of-custody", "verification"],
    dependencies: ["sentinel-core"],
    entitlementKey: "sentinel.evidence",
  },
  {
    id: "simtrace-device-intelligence",
    name: "SimTrace Device Intelligence",
    product: "SimTrace",
    status: "commercial",
    description: "Device identity, IMEI intelligence, device history and authorized telemetry.",
    capabilities: ["devices", "imei", "device-dna", "telemetry"],
    dependencies: [],
    entitlementKey: "simtrace.device-intelligence",
  },
  {
    id: "simtrace-sim-telecom",
    name: "SimTrace SIM & Telecom Intelligence",
    product: "SimTrace",
    status: "commercial",
    description: "SIM, ICCID, MSISDN and telecom intelligence within authorized workflows.",
    capabilities: ["sim", "iccid", "msisdn", "telecom"],
    dependencies: [],
    entitlementKey: "simtrace.sim-telecom",
  },
  {
    id: "simtrace-network-intelligence",
    name: "SimTrace Network Intelligence",
    product: "SimTrace",
    status: "enterprise",
    description: "Authorized network and location intelligence for approved investigations.",
    capabilities: ["network-activity", "cell-data", "location-intelligence"],
    dependencies: ["simtrace-device-intelligence"],
    entitlementKey: "simtrace.network-intelligence",
  },
  {
    id: "simtrace-field-operations",
    name: "SimTrace Field Operations",
    product: "SimTrace",
    status: "enterprise",
    description: "Controlled field-agent workflows, tasking and evidence handoff.",
    capabilities: ["field-tasks", "mobile-agent", "handoff"],
    dependencies: ["sentinel-evidence"],
    entitlementKey: "simtrace.field-operations",
  },
  {
    id: "intelligence-analytics",
    name: "Unified Intelligence Analytics",
    product: "Platform",
    status: "commercial",
    description: "Cross-module analytics, graph views and investigation context.",
    capabilities: ["analytics", "graph", "cross-module-context"],
    dependencies: ["sentinel-core"],
    entitlementKey: "platform.analytics",
  },
  {
    id: "platform-admin",
    name: "Platform Administration",
    product: "Platform",
    status: "core",
    description: "Organizations, roles, security, audit, billing controls and operations.",
    capabilities: ["organizations", "rbac", "security", "billing", "operations"],
    dependencies: [],
    entitlementKey: "platform.admin",
  },
  {
    id: "developer-platform",
    name: "Developer Platform",
    product: "Platform",
    status: "commercial",
    description: "Controlled APIs, webhooks and integration contracts for approved customers.",
    capabilities: ["api", "webhooks", "sdk", "integration"],
    dependencies: ["platform-admin"],
    entitlementKey: "platform.developer",
  },
] as const;

export function getModuleDefinition(id: PlatformModuleId): PlatformModuleDefinition {
  const definition = PLATFORM_MODULES.find((module) => module.id === id);
  if (!definition) throw new Error(`Unknown platform module: ${id}`);
  return definition;
}
