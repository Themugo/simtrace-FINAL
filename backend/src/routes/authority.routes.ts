import { Router } from "express";
import { createUnconfiguredAuthorityReadiness } from "../services/law-enforcement/sovereignty/authorityReadiness.js";

/**
 * Authority-only route composition boundary.
 *
 * This endpoint reports a sanitized, fail-closed dependency assessment.
 * It does not bind operational services, authenticate officers, or expose
 * authority records. The runtime must supply certified adapters before
 * operational routes can be composed.
 */
export function createAuthorityRouter(): Router {
  const router = Router();

  router.get("/runtime-readiness", (_req, res) => {
    const readiness = createUnconfiguredAuthorityReadiness();
    res.status(503).json({
      status: readiness.status.toLowerCase(),
      operationalAccessEnabled: false,
      checkedDependencies: readiness.checkedDependencies,
      blockers: readiness.blockers,
      message: "Authority runtime dependencies and institutional release approvals are not configured.",
    });
  });

  return router;
}
