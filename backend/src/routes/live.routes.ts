import { Router } from "express";
import { LiveOperationsController } from "../controllers/live.controller.js";
import { authenticate, authorizeRoles } from "../middleware/auth.middleware.js";

const router = Router();
router.use(authenticate, authorizeRoles("super_admin"));

router.get("/status", LiveOperationsController.getStatus);
router.get("/events", LiveOperationsController.getEvents);
router.get("/connections", LiveOperationsController.getConnections);

export default router;
