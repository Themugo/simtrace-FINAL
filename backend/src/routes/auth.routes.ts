import { Router } from "express";
import legacyAuthRoutes from "../../routes/auth.js";
import oauthRoutes from "../../routes/oauth.js";
import verificationRoutes from "../../routes/verification.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { UserSession } from "../models/userSession.model.js";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/environment.js";
import { User } from "../../db/index.js";
import { AppError } from "../utils/AppError.js";
import { authRateLimiter, bruteForceProtection } from "../middleware/security.middleware.js";

const router = Router();

// Reuse the established persisted User model, password verification, account lockout,
// verification, password reset and tokenVersion revocation workflows.
router.use("/", authRateLimiter, bruteForceProtection, legacyAuthRoutes);
router.use("/oauth", authRateLimiter, oauthRoutes);
router.use("/verify", authRateLimiter, verificationRoutes);

// A single-device logout revokes the presented bearer token by incrementing the
// existing account tokenVersion. This invalidates all older access tokens.
router.post("/logout", authenticate, requirePersistedAccount, async (req, res, next) => {
  try {
    const authenticated = req as AuthenticatedRequest;
    const user = await User.findById(authenticated.user?.id);
    if (!user) throw AppError.unauthorized();
    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
    const payload = token ? jwt.verify(token, env.JWT_SECRET) as any : {};
    if (payload.sid && token) {
      await UserSession.deleteOne({ userId: authenticated.user!.id, tokenHash: crypto.createHash("sha256").update(token).digest("hex") });
    } else {
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      await user.save();
      await UserSession.deleteMany({ userId: authenticated.user!.id });
    }
    res.json({ success: true, message: "Session revoked. Sign in again to continue." });
  } catch (error) { next(error); }
});

export default router;
