export type AuthorityDependencyState = "READY" | "DEGRADED" | "BLOCKED" | "NOT_CONFIGURED";

export interface AuthorityDependency {
  state: AuthorityDependencyState;
  detailCode?: string;
}

export interface AuthorityReadinessInput {
  dependencies: {
    database: AuthorityDependency;
    modelRegistry: AuthorityDependency;
    authentication: AuthorityDependency;
    officerAuthorization: AuthorityDependency;
    canonicalResolver: AuthorityDependency;
    evidenceStorage: AuthorityDependency;
    evidenceScanner: AuthorityDependency;
    kms: AuthorityDependency;
    audit: AuthorityDependency;
    outbox: AuthorityDependency;
    notificationDelivery: AuthorityDependency;
    workers: AuthorityDependency;
    authorityApi: AuthorityDependency;
  };
  adoptionState: string;
  productionReleaseApproved: boolean;
}

const requiredDependencies = [
  "database", "modelRegistry", "authentication", "officerAuthorization",
  "canonicalResolver", "evidenceStorage", "evidenceScanner", "kms",
  "audit", "outbox", "notificationDelivery", "workers", "authorityApi",
] as const;

/**
 * Pure, fail-closed authority readiness evaluator.
 *
 * This function deliberately does not infer readiness from environment
 * variables or process health. Each dependency must be checked by its
 * owning adapter and supplied by the authority runtime composition root.
 */
export function assessAuthorityReadiness(input: AuthorityReadinessInput) {
  const blockers: Array<{ dependency: string; state: string; detailCode: string }> = requiredDependencies
    .filter((name) => input.dependencies[name].state !== "READY")
    .map((name) => ({
      dependency: name,
      state: input.dependencies[name].state,
      detailCode: input.dependencies[name].detailCode ?? "DEPENDENCY_NOT_CERTIFIED",
    }));

  if (input.adoptionState !== "APPROVED_FOR_PRODUCTION" && input.adoptionState !== "ACTIVE") {
    blockers.push({
      dependency: "governmentAdoption",
      state: "BLOCKED" as const,
      detailCode: "GOVERNMENT_ADOPTION_NOT_APPROVED",
    });
  }

  if (input.productionReleaseApproved !== true) {
    blockers.push({
      dependency: "productionRelease",
      state: "BLOCKED" as const,
      detailCode: "PRODUCTION_RELEASE_NOT_APPROVED",
    });
  }

  const operationalReady = blockers.length === 0;
  return {
    status: operationalReady ? "READY" as const : "BLOCKED" as const,
    operationalAccessEnabled: operationalReady,
    checkedDependencies: requiredDependencies.length,
    blockers,
  };
}

export function createUnconfiguredAuthorityReadiness() {
  const dependencies = Object.fromEntries(
    requiredDependencies.map((name) => [name, {
      state: "NOT_CONFIGURED" as const,
      detailCode: "AUTHORITY_ADAPTER_NOT_BOUND",
    }]),
  ) as AuthorityReadinessInput["dependencies"];

  return assessAuthorityReadiness({
    dependencies,
    adoptionState: "AWAITING_GOVERNMENT_ADOPTION",
    productionReleaseApproved: false,
  });
}
