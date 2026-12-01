import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { sendError } from "../utils/apiResponse.js";

// Legacy AI endpoints performed unscoped Mongoose queries and are intentionally retired.
// Governed analysis is provided by /api/ai-intelligence with tenant/consent checks.
const router = Router();
router.use(authenticate);
router.use((_req, res) => sendError(res, "Legacy AI endpoints are retired. Use the governed /api/ai-intelligence API.", 410, "LEGACY_AI_ENDPOINT_RETIRED"));
export default router;
