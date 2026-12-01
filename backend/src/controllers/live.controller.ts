import { Request, Response, NextFunction } from "express";
import { getActiveConnectionStats, getRecentEvents } from "../websocket/socket.server.js";
import { isDatabaseConnected } from "../config/database.js";
import { RedisService } from "../config/redis.js";
import { sendSuccess } from "../utils/apiResponse.js";

export class LiveOperationsController {
  static async getStatus(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const stats = getActiveConnectionStats();
      const dbConnected = isDatabaseConnected();

      sendSuccess(
        res,
        {
          activeUsers: stats.totalConnections,
          // Device/alert sources are not connected to this controller yet.
          activeDevices: null,
          currentAlerts: null,
          metricsAvailability: "not_configured",
          systemHealth: dbConnected ? "healthy" : "degraded",
          redisStatus: RedisService.isHealthy() ? "connected" : "not_connected",
          queueMetrics: null,
          queueStatus: "not_configured",
          timestamp: new Date().toISOString(),
        },
        "Live operations center status retrieved"
      );
    } catch (err) {
      next(err);
    }
  }

  static async getEvents(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const events = getRecentEvents();
      sendSuccess(res, { events, total: events.length }, "Recent real-time event log retrieved");
    } catch (err) {
      next(err);
    }
  }

  static async getConnections(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const connectionStats = getActiveConnectionStats();
      sendSuccess(res, connectionStats, "Active socket connections retrieved");
    } catch (err) {
      next(err);
    }
  }
}
