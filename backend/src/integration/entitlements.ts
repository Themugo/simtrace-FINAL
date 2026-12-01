import { PLATFORM_MODULES, PlatformModuleId } from "./module-catalog.js";
import { getPostgresPool } from "../db/postgres.js";
import { env } from "../config/environment.js";

export interface EntitlementSnapshot {
  organizationId: string;
  planId: string;
  enabledModules: PlatformModuleId[];
  source: "configuration" | "database";
}
export interface EntitlementProvider {
  getSnapshot(organizationId: string): Promise<EntitlementSnapshot>;
  hasModule(organizationId: string, moduleId: PlatformModuleId): Promise<boolean>;
}

/**
 * Core modules remain available under the platform's baseline policy. Paid modules
 * are enabled only by persisted license_entitlements for an active/trialing
 * subscription (or an explicitly active grace period). This module gate does not
 * replace identity, membership, role, consent, legal-authority or resource checks.
 */
export function resolveEnabledModules(input: {
  subscriptionStatus: string | null;
  graceUntil: Date | string | null;
  now?: Date;
  entitlements: Array<{ feature_key: string; enabled: boolean }>;
}): PlatformModuleId[] {
  const now=input.now??new Date();
  const grace=input.graceUntil?new Date(input.graceUntil):null;
  const commerciallyActive=["active","trialing"].includes(String(input.subscriptionStatus||"")) || (input.subscriptionStatus==="past_due" && !!grace && grace.getTime()>now.getTime());
  const features=new Set(input.entitlements.filter(x=>x.enabled).map(x=>x.feature_key));
  const enabled=new Set(PLATFORM_MODULES.filter(module=>module.status==="core" || (commerciallyActive && module.status!=="future" && features.has(module.entitlementKey))).map(module=>module.id));
  // A paid module is not usable unless every declared module dependency is also licensed.
  let changed=true;
  while(changed){changed=false;for(const module of PLATFORM_MODULES){if(enabled.has(module.id)&&module.dependencies.some(dependency=>!enabled.has(dependency))){enabled.delete(module.id);changed=true;}}}
  return PLATFORM_MODULES.filter(module=>enabled.has(module.id)).map(module=>module.id);
}

export class PostgresEntitlementProvider implements EntitlementProvider {
  private readonly configurationModules=PLATFORM_MODULES.filter(module=>module.status==="core").map(module=>module.id);

  async getSnapshot(organizationId: string): Promise<EntitlementSnapshot> {
    if(!env.POSTGRES_URL) return { organizationId, planId:"platform-evaluation", enabledModules:this.configurationModules, source:"configuration" };
    const pool=getPostgresPool();
    const {rows}=await pool.query(
      `select s.status,s.grace_until,p.code as plan_code from subscriptions s join subscription_plans p on p.id=s.plan_id where s.organization_id=$1`,
      [organizationId]
    );
    const sub=rows[0]??null;
    const entitlements=await pool.query(`select feature_key,enabled from license_entitlements where organization_id=$1`,[organizationId]);
    return {
      organizationId,
      planId:sub?.plan_code||"free",
      enabledModules:resolveEnabledModules({subscriptionStatus:sub?.status??null,graceUntil:sub?.grace_until??null,entitlements:entitlements.rows}),
      source:"database",
    };
  }

  async hasModule(organizationId: string, moduleId: PlatformModuleId): Promise<boolean> {
    const snapshot=await this.getSnapshot(organizationId);
    return snapshot.enabledModules.includes(moduleId);
  }
}

export const entitlementProvider: EntitlementProvider = new PostgresEntitlementProvider();
