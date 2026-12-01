import type { Request, Response, NextFunction } from "express";
import { repositories } from "../repositories/index.js";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { logger } from "../config/logger.js";

const AUDITED_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SENSITIVE_PATHS = /\/(admin|auth|devices|sims|telecom|intelligence|ai|live|cases|evidence|investigations|reports)/i;

export function securityAuditMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.once("finish", () => {
    const authReq = req as AuthenticatedRequest;
    if (!authReq.user?.organizationId || !AUDITED_METHODS.has(req.method) || !SENSITIVE_PATHS.test(req.originalUrl)) return;
    repositories.audit.append({
      organizationId: authReq.user.organizationId,
      actorUserId: authReq.user.id,
      action: `${req.method} ${req.route?.path ?? req.path}`,
      resourceType: "http_request",
      requestId: req.headers["x-request-id"] as string | undefined,
      ipAddress: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null,
      metadata: { statusCode: res.statusCode, path: req.path },
    }).catch((error) => logger.error({ err: error }, "Security audit write failed"));
  });
  next();
}
