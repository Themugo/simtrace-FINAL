import { describe, expect, it } from "vitest";
import { PLATFORM_MODULES } from "../src/integration/module-catalog.js";
import { resolveEnabledModules } from "../src/integration/entitlements.js";

describe("persisted commercial module entitlements",()=>{
  const paid=PLATFORM_MODULES.find(x=>x.status!=="core");
  it("keeps baseline core modules available without an active subscription",()=>{
    const enabled=resolveEnabledModules({subscriptionStatus:null,graceUntil:null,entitlements:[{feature_key:paid?.entitlementKey||"x",enabled:true}]});
    expect(enabled.every(id=>PLATFORM_MODULES.find(x=>x.id===id)?.status==="core")).toBe(true);
  });
  it("does not grant paid modules from an expired subscription",()=>{
    const enabled=resolveEnabledModules({subscriptionStatus:"expired",graceUntil:null,entitlements:[{feature_key:paid?.entitlementKey||"x",enabled:true}]});
    expect(enabled).not.toContain(paid?.id);
  });
  it("grants only explicitly enabled paid features for active subscriptions",()=>{
    const enabled=resolveEnabledModules({subscriptionStatus:"active",graceUntil:null,entitlements:[{feature_key:paid?.entitlementKey||"x",enabled:true}]});
    if(paid) expect(enabled).toContain(paid.id);
  });
  it("does not enable a module when a declared dependency is not licensed",()=>{
    const enabled=resolveEnabledModules({subscriptionStatus:"active",graceUntil:null,entitlements:[{feature_key:"simtrace.network-intelligence",enabled:true}]});
    expect(enabled).not.toContain("simtrace-network-intelligence");
  });
  it("honors a configured past-due grace period but fails closed after it",()=>{
    const now=new Date("2026-11-28T00:00:00Z");
    const input={subscriptionStatus:"past_due",entitlements:[{feature_key:paid?.entitlementKey||"x",enabled:true}],now};
    expect(resolveEnabledModules({...input,graceUntil:"2026-11-29T00:00:00Z"})).toContain(paid?.id);
    expect(resolveEnabledModules({...input,graceUntil:"2026-11-27T00:00:00Z"})).not.toContain(paid?.id);
  });
});
