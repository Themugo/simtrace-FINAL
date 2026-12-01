
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { UserSession } from "../src/models/userSession.model.js";
import { env } from "../src/config/environment.js";
import { User } from "../db/index.js";
import type { Request, Response, NextFunction } from "express";
import type { Socket } from "socket.io";

// -----------------------------------------------------------------------------
// Authenticated request types
// -----------------------------------------------------------------------------

export interface AuthenticatedRequestUser {
  id: string;
  email?: string;
  phone?: string;
  role: string;
  tokenVersion?: number;
  organizationId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedRequestUser;
    }
  }
}

// Use the same validated secret as the active modular API.
const JWT_SECRET: string = env.JWT_SECRET;

type JwtPayload = {
  id: string;
  role?: string;
  tokenVersion?: number;
  sid?: string;
};

interface ModelLike {
  findOne(
    filter: Record<string, unknown>
  ): {
    lean(): Promise<Record<string, unknown> | null>;
  };
}

// -----------------------------------------------------------------------------
// Shared authentication helpers
// -----------------------------------------------------------------------------

function isAccountDisabled(user: unknown): boolean {
  if (!user || typeof user !== "object") {
    return true;
  }

  const account = user as Record<string, unknown>;

  const status = String(account.status ?? "").toLowerCase();

  return (
    account.disabled === true ||
    account.isActive === false ||
    ["disabled", "suspended", "deleted", "blocked"].includes(status)
  );
}

function getTokenVersion(user: unknown): number {
  if (!user || typeof user !== "object") {
    return 0;
  }

  const version = (user as Record<string, unknown>).tokenVersion;

  return typeof version === "number" ? version : 0;
}

function getAuthenticatedUser(
  user: unknown,
  fallbackId?: string
): AuthenticatedRequestUser {
  const account = user as Record<string, unknown>;

  const id = String(account.id ?? account._id ?? fallbackId ?? "");

  const role =
    typeof account.role === "string"
      ? account.role
      : "user";

  const authenticatedUser: AuthenticatedRequestUser = {
    id,
    role,
  };

  if (typeof account.email === "string") {
    authenticatedUser.email = account.email;
  }

  if (typeof account.phone === "string") {
    authenticatedUser.phone = account.phone;
  }

  if (typeof account.tokenVersion === "number") {
    authenticatedUser.tokenVersion = account.tokenVersion;
  }

  if (account.organizationId != null) {
    authenticatedUser.organizationId = String(account.organizationId);
  }

  return authenticatedUser;
}

function getSessionPromise(payload: JwtPayload, token: string) {
  return UserSession.findOneAndUpdate(
    {
      userId: payload.id,
      tokenHash: crypto
        .createHash("sha256")
        .update(token)
        .digest("hex"),
      expiresAt: { $gt: new Date() },
    },
    {
      $set: { lastActive: new Date() },
    },
    {
      new: true,
    }
  );
}

// -----------------------------------------------------------------------------
// HTTP authentication middleware
// -----------------------------------------------------------------------------

export function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const header = req.headers.authorization || "";

  // Personal account routes accept only session-backed bearer authentication.
  // Partner/institution API credentials must use their separately scoped,
  // approved integration adapters; a legacy plaintext User.apiKey must never
  // grant access to /api/auth profile or account-management endpoints.
  if (req.headers["x-api-key"]) {
    return res.status(401).json({ error: "API-key authentication is not supported for personal account routes" });
  }

  // JWT authentication path.
  if (!header.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Authorization required",
    });
  }

  const token = header.slice(7);

  let payload: JwtPayload;

  try {
    payload = jwt.verify(token, JWT_SECRET) as JwtPayload;
  } catch {
    return res.status(401).json({
      error: "Invalid or expired token",
    });
  }

  if (!payload || typeof payload.id !== "string" || !payload.id.trim()) {
    return res.status(401).json({
      error: "Invalid token payload",
    });
  }
  if (typeof payload.sid !== "string" || !payload.sid.trim()) {
    return res.status(401).json({ error: "A persisted session-backed token is required" });
  }

  // Load the live user so role, account and permission changes take effect.
  // Session-backed tokens are checked against their stored session record.
  Promise.all([
    User.findById(payload.id),
    getSessionPromise(payload, token),
  ])
    .then(([user, session]) => {
      if (!user || !session) {
        return res.status(401).json({
          error: "Invalid, expired or revoked session",
        });
      }

      if (isAccountDisabled(user)) {
        return res.status(403).json({
          error: "This account is not permitted to continue.",
        });
      }

      if (getTokenVersion(user) !== (payload.tokenVersion ?? 0)) {
        return res.status(401).json({
          error: "Token has been revoked",
        });
      }

      req.user = getAuthenticatedUser(user, payload.id);

      if (!req.user.id) {
        return res.status(401).json({
          error: "Invalid authenticated account",
        });
      }

      next();
    })
    .catch(next);
}

// -----------------------------------------------------------------------------
// Role authorization
// -----------------------------------------------------------------------------

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const role = req.user?.role;

  if (role !== "admin" && role !== "super_admin") {
    return res.status(403).json({
      error: "Admin access required",
    });
  }

  next();
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const role = req.user?.role;

    if (!role || !roles.includes(role)) {
      return res.status(403).json({
        error: "Insufficient permissions",
      });
    }

    next();
  };
}

// -----------------------------------------------------------------------------
// User ownership authorization
// -----------------------------------------------------------------------------

export function requireSelfOrAdmin(paramName: string = "userId") {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.user;
    const role = user?.role;

    const requestedUserId = String(req.params[paramName] ?? "");

    if (
      String(user?.id ?? "") === requestedUserId ||
      role === "admin" ||
      role === "super_admin"
    ) {
      return next();
    }

    return res.status(403).json({
      error: "Forbidden: you can only access your own resources",
    });
  };
}

export function requireRecordOwner(opts: {
  model: ModelLike;
  idParam: string;
  idField?: string;
  ownerFields: string[];
}) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const user = req.user;
      const role = user?.role;

      if (role === "admin" || role === "super_admin") {
        return next();
      }

      if (!user?.id) {
        return res.status(401).json({
          error: "Authentication required",
        });
      }

      const idField = opts.idField || opts.idParam;

      const rec = await opts.model
        .findOne({
          [idField]: req.params[opts.idParam],
        })
        .lean();

      if (!rec) {
        return res.status(404).json({
          error: "Not found",
        });
      }

      const uid = String(user.id);

      const owned = opts.ownerFields.some(
        (field) =>
          rec[field] != null &&
          String(rec[field]) === uid
      );

      if (!owned) {
        return res.status(403).json({
          error: "Forbidden: you can only access your own resources",
        });
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireDeviceOwner(paramName: string = "deviceId") {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const user = req.user;
      const role = user?.role;

      if (role === "admin" || role === "super_admin") {
        return next();
      }

      if (!user?.id) {
        return res.status(401).json({
          error: "Authentication required",
        });
      }

      const { Device } = await import("../db/index.js");

      const device = await Device.findById(
        req.params[paramName]
      ).lean() as Record<string, unknown> | null;

      if (!device) {
        return res.status(404).json({
          error: "Device not found",
        });
      }

      if (String(device.owner) !== String(user.id)) {
        return res.status(403).json({
          error: "Forbidden: you can only access your own devices",
        });
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

// -----------------------------------------------------------------------------
// Organization authorization
// -----------------------------------------------------------------------------

export function requireOrgAdmin(paramName: string = "id") {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const user = req.user;
      const role = user?.role;

      if (role === "admin" || role === "super_admin") {
        return next();
      }

      if (!user?.id) {
        return res.status(401).json({
          error: "Authentication required",
        });
      }

      const { OrganizationMember } = await import("../db/index.js");

      const membership = await OrganizationMember.findOne({
        organization: req.params[paramName],
        user: user.id,
      }).lean() as Record<string, unknown> | null;

      if (
        membership &&
        (membership.role === "owner" || membership.role === "admin")
      ) {
        return next();
      }

      return res.status(403).json({
        error: "Forbidden: requires organization owner/admin",
      });
    } catch (err) {
      next(err);
    }
  };
}

// -----------------------------------------------------------------------------
// Socket.IO authentication
// -----------------------------------------------------------------------------

export function authenticateSocket(
  socket: Socket,
  next: (err?: Error) => void
) {
  const token = socket.handshake.auth?.token as string | undefined;

  if (!token) {
    return next(new Error("Authentication required"));
  }

  let payload: JwtPayload;

  try {
    payload = jwt.verify(token, JWT_SECRET) as JwtPayload;
  } catch {
    return next(new Error("Invalid token"));
  }

  if (!payload || typeof payload.id !== "string" || !payload.id.trim()) {
    return next(new Error("Invalid token payload"));
  }

  Promise.all([
    User.findById(payload.id),
    getSessionPromise(payload, token),
  ])
    .then(([user, session]) => {
      if (!user || !session) {
        return next(new Error("Invalid or revoked session"));
      }

      if (isAccountDisabled(user)) {
        return next(new Error("Account is not permitted to connect"));
      }

      if (getTokenVersion(user) !== (payload.tokenVersion ?? 0)) {
        return next(new Error("Token has been revoked"));
      }

      const authenticatedUser = getAuthenticatedUser(user, payload.id);

      socket.data.userId = authenticatedUser.id;
      socket.data.role = authenticatedUser.role;

      if (authenticatedUser.organizationId) {
        socket.data.organizationId = authenticatedUser.organizationId;
      }

      next();
    })
    .catch(() => {
      next(new Error("Authentication failed"));
    });
}

// -----------------------------------------------------------------------------
// JWT token helpers
// -----------------------------------------------------------------------------

export function signToken(
  user: {
    _id: string;
    role: string;
    email?: string;
    tokenVersion?: number;
  },
  sessionId?: string
) {
  return jwt.sign(
    {
      id: user._id,
      role: user.role,
      email: user.email,
      tokenVersion: user.tokenVersion ?? 0,
      ...(sessionId ? { sid: sessionId } : {}),
    },
    JWT_SECRET,
    { expiresIn: "7d" } as jwt.SignOptions
  );
}

export async function issueSessionToken(
  user: {
    _id: string;
    role: string;
    email?: string;
    tokenVersion?: number;
  },
  req: Request
): Promise<string> {
  const sessionId = crypto.randomUUID();

  const token = signToken(user, sessionId);

  await UserSession.create({
    userId: String(user._id),
    tokenHash: crypto
      .createHash("sha256")
      .update(token)
      .digest("hex"),
    ipAddress: req.ip,
    device: req.get("user-agent")?.slice(0, 300),
    lastActive: new Date(),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });

  return token;
}
