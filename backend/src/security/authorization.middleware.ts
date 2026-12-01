import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { AppError } from "../utils/AppError.js";
import { hasSecurityPermission, type SecurityPermission } from "./policy.js";

export function requirePermission(permission: SecurityPermission) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(AppError.unauthorized());
    if (!hasSecurityPermission(req.user.role, permission)) return next(AppError.forbidden("Insufficient permission for this operation"));
    next();
  };
}

export function requirePrivilegedOperation(...allowedRoles: string[]) {
  const roles = new Set(allowedRoles.map((role) => role.toUpperCase()));
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(AppError.unauthorized());
    if (!roles.has((req.user.role ?? "").toUpperCase())) return next(AppError.forbidden("Privileged operation requires an authorized role"));
    next();
  };
}
