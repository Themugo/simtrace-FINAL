// services/otp.ts — shared OTP generation/send, extracted from
// routes/verification.ts so other flows (e.g. registration) can trigger the
// same email/SMS verification code without duplicating the SendGrid/Africa's
// Talking/Twilio wiring. routes/verification.ts's /send endpoint now just
// calls sendOtpCode(); behavior/response shape is unchanged.
import mongoose from "mongoose";
import { randomInt } from "crypto";
import bcrypt from "bcryptjs";
import { sendEmail, sendSMS } from "./notify.js";
import { twilioConfigured, placeVerificationCall, sendTwilioSms } from "./twilio.js";

export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_ATTEMPTS = 5;

const verificationSchema = new mongoose.Schema({
  destination: { type: String, required: true, index: true },
  channel: { type: String, enum: ["email", "sms", "call"], required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
});
verificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const VerificationCode =
  mongoose.models.VerificationCode || mongoose.model("VerificationCode", verificationSchema);

export function genCode(): string {
  return String(randomInt(100000, 1000000)); // cryptographically secure 6-digit code
}

export type OtpChannel = "email" | "sms" | "call";

export async function sendOtpCode(channel: OtpChannel, destination: string) {
  if (channel === "email" && !process.env.SENDGRID_API_KEY) {
    return { ok: false as const, status: 503, error: "Email verification is not configured. Contact support." };
  }
  if (channel === "sms" && !((process.env.AT_API_KEY && process.env.AT_USERNAME) || twilioConfigured())) {
    return { ok: false as const, status: 503, error: "SMS verification is not configured. Contact support." };
  }
  if (channel === "call" && !twilioConfigured()) {
    return { ok: false as const, status: 503, error: "Phone-call verification is not configured. Use email or SMS when available." };
  }

  const code = genCode();
  const codeHash = await bcrypt.hash(code, 10);
  await VerificationCode.findOneAndUpdate(
    { destination, channel },
    { destination, channel, codeHash, attempts: 0, expiresAt: new Date(Date.now() + CODE_TTL_MS), createdAt: new Date() },
    { upsert: true, new: true },
  );

  const body = `Your SIMTRACE verification code is ${code}. It expires in 10 minutes.`;
  try {
    if (channel === "email") {
      await sendEmail(destination, "SIMTRACE verification code", body);
    } else if (channel === "sms") {
      if (process.env.AT_API_KEY && process.env.AT_USERNAME) await sendSMS(destination, body);
      else if (twilioConfigured()) {
        const accepted = await sendTwilioSms(destination, body);
        if (!accepted) throw new Error("SMS provider rejected the verification message");
      }
    } else {
      const accepted = await placeVerificationCall(destination, code);
      if (!accepted) throw new Error("Voice provider rejected the verification call");
    }
  } catch {
    await VerificationCode.deleteOne({ destination, channel });
    return { ok: false as const, status: 502, error: "The verification message could not be submitted. Please try again." };
  }

  return { ok: true as const, channel, ttlSeconds: CODE_TTL_MS / 1000 };
}
