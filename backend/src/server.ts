import http from "http";
import { createApp } from "./app.js";
import { connectDatabase } from "./config/database.js";
import { connectPostgres } from "./db/postgres.js";
import { env } from "./config/environment.js";
import { logger } from "./config/logger.js";
import { assertRuntimePlaneSafety } from "./services/law-enforcement/sovereignty/providerBoundary.js";
import { initializeWebSocketServer } from "./websocket/socket.server.js";
import { startNotificationWorker, stopNotificationWorker } from "./workers/notification.worker.js";
import { startCommercialWorker, stopCommercialWorker } from "./workers/commercial.worker.js";
import { startRecoveryNetworkWorker, stopRecoveryNetworkWorker } from "./workers/recoveryNetwork.worker.js";

async function bootstrap() {
  try {
    logger.info("⚡ Initializing SimTrace Enterprise Backend Server...");

    // Stage 1 sovereignty guard: provider deployments cannot receive authority
    // credentials; authority deployments remain fail-closed until all repositories
    // and route composition are migrated to the dedicated authority connection.
    assertRuntimePlaneSafety();

    // 1. Connect the primary MongoDB account/device store.
    await connectDatabase();

    // 2. Production requires the canonical PostgreSQL commercial ledger.
    // Fail startup rather than accepting traffic with billing/finance unavailable.
    if (env.POSTGRES_URL) await connectPostgres();

    // 3. Initialize Express Application
    const app = createApp();

    // 4. Create HTTP & WebSocket Server
    const server = http.createServer(app);
    initializeWebSocketServer(server);
    startNotificationWorker();
    startCommercialWorker();
    startRecoveryNetworkWorker();

    // 5. Listen on PORT
    const port = env.PORT;
    server.listen(port, () => {
      logger.info(`🚀 SimTrace Backend running in ${env.NODE_ENV} mode on port ${port}`);
      logger.info(`🔍 Health check available at: http://localhost:${port}/api/health`);
    });

    // Handle graceful shutdown
    const shutdown = (signal: string) => {
      logger.info(`Received ${signal}. Gracefully shutting down server...`);
      stopNotificationWorker();
      stopCommercialWorker();
      stopRecoveryNetworkWorker();
      server.close(() => {
        logger.info("HTTP server closed.");
        process.exit(0);
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (err: any) {
    logger.error(`❌ Server startup failed: ${err.message}`);
    process.exit(1);
  }
}

bootstrap();
