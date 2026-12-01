import assert from "node:assert/strict";
import { assessAuthorityReadiness, createUnconfiguredAuthorityReadiness } from "../src/services/law-enforcement/sovereignty/authorityReadiness.ts";

const unconfigured = createUnconfiguredAuthorityReadiness();
assert.equal(unconfigured.status, "BLOCKED");
assert.equal(unconfigured.operationalAccessEnabled, false);
assert.ok(unconfigured.blockers.length >= 15);

const readyDependencies = Object.fromEntries([
  "database", "modelRegistry", "authentication", "officerAuthorization",
  "canonicalResolver", "evidenceStorage", "evidenceScanner", "kms",
  "audit", "outbox", "notificationDelivery", "workers", "authorityApi",
].map((name) => [name, { state: "READY" }]));

const approved = assessAuthorityReadiness({
  dependencies: readyDependencies,
  adoptionState: "APPROVED_FOR_PRODUCTION",
  productionReleaseApproved: true,
});
assert.equal(approved.status, "READY");
assert.equal(approved.operationalAccessEnabled, true);

const noRelease = assessAuthorityReadiness({
  dependencies: readyDependencies,
  adoptionState: "ACTIVE",
  productionReleaseApproved: false,
});
assert.equal(noRelease.status, "BLOCKED");
assert.equal(noRelease.operationalAccessEnabled, false);
assert.ok(noRelease.blockers.some((item) => item.dependency === "productionRelease"));

const oneDependencyDown = assessAuthorityReadiness({
  dependencies: { ...readyDependencies, kms: { state: "BLOCKED", detailCode: "KMS_OFFLINE" } },
  adoptionState: "ACTIVE",
  productionReleaseApproved: true,
});
assert.equal(oneDependencyDown.status, "BLOCKED");
assert.equal(oneDependencyDown.operationalAccessEnabled, false);
assert.ok(oneDependencyDown.blockers.some((item) => item.dependency === "kms" && item.detailCode === "KMS_OFFLINE"));

console.log("PASS unconfigured authority runtime remains blocked");
console.log("PASS complete dependency set plus formal adoption/release can satisfy readiness policy");
console.log("PASS missing production release approval blocks activation");
console.log("PASS single critical dependency failure blocks activation");
console.log("RESULT 4/4 passed");
