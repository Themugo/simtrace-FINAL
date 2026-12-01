import { Router } from "express";
import healthRoutes from "./health.routes.js";
import authRoutes from "./auth.routes.js";
import liveRoutes from "./live.routes.js";
import intelligenceRoutes from "./intelligence.routes.js";
import aiRoutes from "./ai.routes.js";
import deviceRoutes from "./device.routes.js";
import imeiRoutes from "./imei.routes.js";
import recoveryRoutes from "./recovery.routes.js";
import locationRoutes from "./location.routes.js";
import notificationRoutes from "./notification.routes.js";
import familySafetyRoutes from "./family-safety.routes.js";
import aiIntelligenceRoutes from "./ai-intelligence.routes.js";
import commercialRoutes from "./commercial.routes.js";
import platformIntegrationRoutes from "./platform-integration.routes.js";
import personalSafetyRoutes from "./personal-safety.routes.js";
import businessInspectionRoutes from "./business-inspection.routes.js";
import repairerRoutes from "./repairer.routes.js";
import federationRoutes from "./federation.routes.js";
import insuranceFoundationRoutes from "./insurance-foundation.routes.js";
import { createEnrollmentRouters } from "./enrollment.routes.js";
import { createRecoveryNetworkRouters } from "./deviceDetection.routes.js";
import { productionRecoveryNetworkDeps } from "../services/recoveryNetwork/wiring.js";
import { productionEnrollmentDeps } from "../services/enrollment/wiring.js";

const apiRouter = Router();

apiRouter.use("/", healthRoutes);
apiRouter.use("/auth", authRoutes);
apiRouter.use("/live", liveRoutes);
apiRouter.use("/intelligence", intelligenceRoutes);
apiRouter.use("/ai", aiRoutes);
apiRouter.use("/ai-intelligence", aiIntelligenceRoutes);
apiRouter.use("/commercial", commercialRoutes);
apiRouter.use("/", platformIntegrationRoutes);
apiRouter.use("/devices", deviceRoutes);
apiRouter.use("/imei", imeiRoutes);
apiRouter.use("/recovery", recoveryRoutes);
apiRouter.use("/location", locationRoutes);
apiRouter.use("/notifications", notificationRoutes);
apiRouter.use("/family-safety", familySafetyRoutes);
apiRouter.use("/personal-safety", personalSafetyRoutes);
apiRouter.use("/business", businessInspectionRoutes);
apiRouter.use("/repairer", repairerRoutes);
apiRouter.use("/federation", federationRoutes);
apiRouter.use("/insurance", insuranceFoundationRoutes);

// Device enrollment & identity assurance (consumer + enterprise tracks, platform oversight).
const enrollmentRouters = createEnrollmentRouters({ deps: productionEnrollmentDeps });
apiRouter.use("/enrollment", enrollmentRouters.enrollment);
apiRouter.use("/enterprise", enrollmentRouters.enterprise);
apiRouter.use("/admin/enrollment", enrollmentRouters.admin);
// Canonical recovery network: scanner trust, beacon credentials, detection intake and sightings.
const recoveryNetworkRouters = createRecoveryNetworkRouters({ deps: productionRecoveryNetworkDeps });
apiRouter.use("/recovery-network", recoveryNetworkRouters.network);
apiRouter.use("/admin/recovery-network", recoveryNetworkRouters.admin);

export default apiRouter;
