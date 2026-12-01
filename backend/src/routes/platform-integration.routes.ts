import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { requireOrganization, OrganizationRequest } from "../middleware/organization.middleware.js";
import { getUnifiedWorkspaceSnapshot } from "../integration/unified-platform.service.js";
import { PLATFORM_MODULES } from "../integration/module-catalog.js";
import { SENTINEL_BRIDGE_VERSION } from "../integration/sentinel-bridge.contract.js";

const router = Router();

router.get("/platform/modules", authenticate, (_req, res) => {
  res.json({ bridgeVersion: SENTINEL_BRIDGE_VERSION, modules: PLATFORM_MODULES });
});

router.get("/platform/workspace", authenticate, requireOrganization, async (req, res) => {
  const organizationId = (req as OrganizationRequest).organizationId;
  res.json(await getUnifiedWorkspaceSnapshot(organizationId));
});

export default router;
