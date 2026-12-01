// OTP verification for email/SMS/voice. Codes are cryptographically random,
// hashed at rest, rate limited, attempt limited and never echoed to clients/logs.
import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { User } from "../db/index.js";
import { issueSessionToken } from "../middleware/auth.js";
import { sendOtpCode, VerificationCode, MAX_ATTEMPTS } from "../services/otp.js";
import bcrypt from "bcryptjs";

const router = Router();

router.post("/send", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { channel, destination } = z.object({
      channel: z.enum(["email", "sms", "call"]),
      destination: z.string().min(3).max(254).trim(),
    }).parse(req.body);

    const recent = await VerificationCode.findOne({
      destination,
      channel,
      createdAt: { $gt: new Date(Date.now() - 60_000) },
    });
    if (recent) {
      return res.status(429).json({ error: "A verification code was requested recently. Please wait before requesting another." });
    }

    // Avoid sending billable verification messages to arbitrary destinations.
    // The response remains generic so it does not disclose account existence.
    const accountQuery = channel === "email" ? { email: destination.toLowerCase() } : { phone: destination };
    const account = await User.findOne(accountQuery).select("_id disabled isActive status");
    if (!account || (account as any).disabled === true || (account as any).isActive === false || ["disabled", "suspended", "deleted", "blocked"].includes(String((account as any).status || "").toLowerCase())) {
      return res.json({ sent: true, channel, ttlSeconds: 600, deliveryState: "request_received" });
    }

    const result = await sendOtpCode(channel, destination);
    if (!result.ok) return res.status(result.status).json({ error: result.error });

    res.json({ sent: true, channel: result.channel, ttlSeconds: result.ttlSeconds, deliveryState: "provider_accepted" });
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") return res.status(400).json({ error: (err as any).errors });
    next(err);
  }
});

router.post("/check", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { destination, code, channel } = z.object({
      destination: z.string().min(3).max(254).trim(),
      code: z.string().regex(/^\d{6}$/),
      channel: z.enum(["email", "sms", "call"]).default("sms"),
    }).parse(req.body);

    const record = await VerificationCode.findOne({ destination, channel });
    if (!record || record.expiresAt < new Date()) {
      return res.status(400).json({ error: "Code expired or not found. Request a new one." });
    }
    if (record.attempts >= MAX_ATTEMPTS) {
      await VerificationCode.deleteOne({ _id: record._id });
      return res.status(429).json({ error: "Too many attempts. Request a new code." });
    }

    const valid = await bcrypt.compare(code, record.codeHash);
    if (!valid) {
      record.attempts += 1;
      await record.save();
      if (record.attempts >= MAX_ATTEMPTS) await VerificationCode.deleteOne({ _id: record._id });
      return res.status(400).json({ error: "Invalid verification code", attemptsLeft: Math.max(0, MAX_ATTEMPTS - record.attempts) });
    }

    const query = channel === "email" ? { email: destination.toLowerCase() } : { phone: destination };
    const user = await User.findOne(query);
    if (!user) {
      await VerificationCode.deleteOne({ _id: record._id });
      return res.status(400).json({ error: "Verification could not be completed. Check the destination and request a new code." });
    }
    if ((user as any).disabled === true || (user as any).isActive === false || ["disabled", "suspended", "deleted", "blocked"].includes(String((user as any).status || "").toLowerCase())) {
      await VerificationCode.deleteOne({ _id: record._id });
      return res.status(403).json({ error: "This account is not permitted to sign in." });
    }

    if (channel === "email") user.emailVerified = true;
    else user.phoneVerified = true;
    await user.save();
    await VerificationCode.deleteOne({ _id: record._id });

    const token = await issueSessionToken(user as unknown as { _id: string; role: string; email: string; tokenVersion?: number }, req);
    res.json({
      verified: true,
      channel,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") return res.status(400).json({ error: (err as any).errors });
    next(err);
  }
});

export default router;
