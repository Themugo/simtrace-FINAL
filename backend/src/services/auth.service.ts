import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/environment.js";
import { AppError } from "../utils/AppError.js";

export class AuthService {
  static async hashPassword(password: string): Promise<string> {
    const salt = await bcrypt.genSalt(10);
    return bcrypt.hash(password, salt);
  }

  static async comparePasswords(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  /**
   * Non-persisted JWT issuance is intentionally disabled. All active bearer
   * tokens must be created through issueSessionToken, which persists a hashed
   * session record and embeds its session identifier for revocation checks.
   */
  static generateToken(_payload: { userId: string; role: string; email?: string; phone?: string; organizationId?: string }): string {
    throw new Error("Session-backed token issuance is required; use issueSessionToken.");
  }

  static verifyToken(token: string): any {
    try {
      return jwt.verify(token, env.JWT_SECRET);
    } catch (err) {
      throw AppError.unauthorized("Invalid or expired authorization token");
    }
  }
}
