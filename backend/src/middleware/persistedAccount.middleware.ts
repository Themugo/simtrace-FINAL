import { Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import { AppError } from "../utils/AppError.js";
import { AuthenticatedRequest } from "./auth.middleware.js";

export async function requirePersistedAccount(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authenticated = req as AuthenticatedRequest;
    const userId = authenticated.user?.id;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      throw AppError.unauthorized("A valid persisted account is required");
    }

    const user = await mongoose.connection.collection("users").findOne(
      { _id: new mongoose.Types.ObjectId(userId) },
      { projection: { role: 1, tokenVersion: 1, status: 1, isActive: 1, disabled: 1 } },
    );

    if (!user) throw AppError.unauthorized("A valid persisted account is required");
    if (user.disabled === true || user.isActive === false ||
        ["disabled", "suspended", "deleted", "blocked"].includes(String(user.status || "").toLowerCase())) {
      throw AppError.forbidden("This account is not permitted to manage devices");
    }

    const tokenVersion = authenticated.user?.tokenVersion ?? 0;
    if (typeof user.tokenVersion === "number" && user.tokenVersion !== tokenVersion) {
      throw AppError.unauthorized("This session has been revoked");
    }

    // Authorization uses the persisted role, never a client-controlled JWT role.
    authenticated.user!.role = typeof user.role === "string" ? user.role : "user";
    next();
  } catch (error) {
    next(error);
  }
}
