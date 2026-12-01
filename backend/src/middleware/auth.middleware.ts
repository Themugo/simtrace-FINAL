import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { UserSession } from "../models/userSession.model.js";
import { User } from "../../db/index.js";
import { env } from "../config/environment.js";
import { AppError } from "../utils/AppError.js";
import { evaluatePersistedAccount } from "../security/authenticationFacts.js";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email?: string;
    phone?: string;
    role: string;
    tokenVersion?: number;
    organizationId?: string;
    displayName?: string;
    emailVerified?: boolean;
    phoneVerified?: boolean;
  };
}

export function authenticate(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(AppError.unauthorized("Authentication token missing"));
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) return next(AppError.unauthorized("Authentication token missing"));

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as Record<string, unknown>;
    const userId = decoded.userId || decoded.id || decoded.sub;
    if (typeof userId !== "string" || userId.length === 0) {
      return next(AppError.unauthorized("Session token does not contain a valid user identity"));
    }
    if (typeof decoded.sid !== "string" || decoded.sid.length === 0) {
      return next(AppError.unauthorized("A persisted session-backed token is required"));
    }

    const sessionCheck = UserSession.findOneAndUpdate({
      userId,
      tokenHash: crypto.createHash("sha256").update(token).digest("hex"),
      expiresAt: { $gt: new Date() },
    }, { $set: { lastActive: new Date() } }, { new: true });

    // Always resolve the live account. Never authorize privileged access from
    // stale JWT role/status claims: account suspension, role changes and global
    // token-version revocation must take effect on the next request.
    void Promise.all([User.findById(userId).lean(), sessionCheck]).then(([account, session]) => {
      if (!account || !session) return next(AppError.unauthorized("Session has expired, been revoked, or the account no longer exists"));

      const persisted = account as unknown as Record<string, unknown>;
      const decision = evaluatePersistedAccount(persisted, decoded.tokenVersion);
      if (!decision.allowed && decision.reason === "account_disabled") {
        return next(AppError.forbidden("This account is not permitted to continue"));
      }
      if (!decision.allowed) return next(AppError.unauthorized("This session has been revoked or the account no longer exists"));

      req.user = {
        id: userId,
        email: typeof persisted.email === "string" ? persisted.email : undefined,
        phone: typeof persisted.phone === "string" ? persisted.phone : undefined,
        role: decision.role,
        tokenVersion: decision.tokenVersion,
        organizationId: persisted.organizationId == null ? undefined : String(persisted.organizationId),
        displayName: typeof persisted.displayName === "string" ? persisted.displayName :
          (typeof persisted.name === "string" ? persisted.name : undefined),
        emailVerified: persisted.emailVerified === true || persisted.email_verified === true,
        phoneVerified: persisted.phoneVerified === true || persisted.phone_verified === true,
      };
      next();
    }).catch(next);
  } catch {
    next(AppError.unauthorized("Invalid or expired session token"));
  }
}

export function authorizeRoles(...roles: string[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(AppError.unauthorized());
    }
    if (!roles.includes(req.user.role)) {
      return next(AppError.forbidden(`Role '${req.user.role}' is not authorized to access this resource`));
    }
    next();
  };
}
