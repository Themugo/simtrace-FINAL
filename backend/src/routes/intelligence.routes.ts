import { Router } from "express";
import { IntelligenceController } from "../controllers/intelligence.controller.js";
import { authenticate, authorizeRoles } from "../middleware/auth.middleware.js";

const router = Router();
router.use(authenticate, authorizeRoles("super_admin"));

router.get("/search", IntelligenceController.search);
router.get("/entity/:id/timeline", IntelligenceController.getTimeline);
router.get("/graph/:entityId", IntelligenceController.getGraphVisualization);
router.get("/risk/:entityId", (_req, res) => res.status(410).json({ success: false, errorCode: "LEGACY_RISK_ENDPOINT_RETIRED", message: "Unscoped legacy risk evaluation is retired. Use /api/ai-intelligence with an authenticated organisation context." }));

router.post("/entity", IntelligenceController.createEntity);
router.post("/relationship", IntelligenceController.createRelationship);

export default router;
