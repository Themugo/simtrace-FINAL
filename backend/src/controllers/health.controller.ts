import { Request, Response } from "express";
import { isDatabaseConnected } from "../config/database.js";
import { sendError, sendSuccess } from "../utils/apiResponse.js";

const startTime = Date.now();

export function getHealthStatus(_req: Request, res: Response): void {
  const dbConnected = isDatabaseConnected();
  const uptimeSeconds = (Date.now() - startTime) / 1000;

  // Keep this public readiness endpoint minimal: do not expose process memory,
  // environment names or other operational details to unauthenticated callers.
  const healthData = {
    status: dbConnected ? "healthy" : "degraded",
    database: dbConnected ? "connected" : "disconnected",
    uptimeSeconds: Number(uptimeSeconds.toFixed(2)),
    version: "1.0.0",
    timestamp: new Date().toISOString(),
  };

  if (!dbConnected) {
    sendError(res, "Service dependency unavailable", 503, "DEPENDENCY_UNAVAILABLE");
    return;
  }

  sendSuccess(res, healthData, "Service is ready");
}
