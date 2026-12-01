import type { Request, Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "./auth.middleware.js";
import { AppError } from "../utils/AppError.js";

export interface OrganizationRequest extends AuthenticatedRequest {
  organizationId: string;
}

/** Require organization context from the authenticated token; never trust a client-supplied org id. */
export function requireOrganization(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const organizationRequest = req as OrganizationRequest;
  const organizationId = organizationRequest.user?.organizationId;
  if (!organizationId) {
    return next(AppError.forbidden("An organization context is required for this operation"));
  }
  organizationRequest.organizationId = organizationId;
  next();
}
