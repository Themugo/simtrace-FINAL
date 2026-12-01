import { Request, Response, NextFunction } from "express";
import { sendSuccess } from "../utils/apiResponse.js";
import { AppError } from "../utils/AppError.js";

export class AuthController {
  /**
   * The modular API currently has no persisted-user credential verifier.
   * Fail closed rather than issuing synthetic user identities and valid JWTs.
   * The legacy persisted-user auth flow is inventoried for a controlled Phase 1 migration.
   */
  static async login(_req: Request, _res: Response, next: NextFunction): Promise<void> {
    next(new AppError(
      "Authentication is temporarily unavailable while persisted account verification is being integrated.",
      503,
      "AUTHENTICATION_UNAVAILABLE",
    ));
  }

  private static unavailable(operation: string, next: NextFunction): void {
    next(new AppError(
      `${operation} is temporarily unavailable while persisted account authentication is being integrated.`,
      503,
      "AUTHENTICATION_UNAVAILABLE",
    ));
  }

  static async register(_req: Request, _res: Response, next: NextFunction): Promise<void> {
    AuthController.unavailable("Registration", next);
  }

  static async refresh(_req: Request, _res: Response, next: NextFunction): Promise<void> {
    AuthController.unavailable("Session refresh", next);
  }

  static async logout(_req: Request, _res: Response, next: NextFunction): Promise<void> {
    AuthController.unavailable("Logout", next);
  }

  static async me(req: any, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw AppError.unauthorized();
      }
      sendSuccess(res, { user: req.user }, "Current user context retrieved");
    } catch (err) {
      next(err);
    }
  }
}
