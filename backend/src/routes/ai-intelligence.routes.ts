import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { AIIntelligenceController } from "../controllers/aiIntelligence.controller.js";

const router = Router();
router.use(authenticate);
router.get("/capabilities", AIIntelligenceController.capabilities);
router.get("/governance", AIIntelligenceController.governance);
router.get("/overview", AIIntelligenceController.overview);
router.get("/analyses", AIIntelligenceController.list);
router.post("/analyses", AIIntelligenceController.create);
router.get("/analyses/:id", AIIntelligenceController.get);
router.get("/analyses/:id/reviews", AIIntelligenceController.reviewHistory);
router.get("/reviews", AIIntelligenceController.reviewQueue);
router.post("/reviews/:id/decision", AIIntelligenceController.review);
export default router;
