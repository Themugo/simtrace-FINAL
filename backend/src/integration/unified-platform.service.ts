import { PLATFORM_MODULES, PlatformModuleId } from "./module-catalog.js";
import { entitlementProvider, EntitlementSnapshot } from "./entitlements.js";

export interface UnifiedWorkspaceSnapshot {
  organizationId: string;
  planId: string;
  modules: Array<{
    id: PlatformModuleId;
    name: string;
    product: string;
    enabled: boolean;
    status: string;
  }>;
}

export async function getUnifiedWorkspaceSnapshot(organizationId: string): Promise<UnifiedWorkspaceSnapshot> {
  const entitlements: EntitlementSnapshot = await entitlementProvider.getSnapshot(organizationId);
  return {
    organizationId,
    planId: entitlements.planId,
    modules: PLATFORM_MODULES.map((module) => ({
      id: module.id,
      name: module.name,
      product: module.product,
      enabled: entitlements.enabledModules.includes(module.id),
      status: module.status,
    })),
  };
}
