import mongoose, { Schema } from "mongoose";

/** Single-use OIDC nonces for native sign-in (Apple). Only the SHA-256 of the nonce is stored. */
const authNonceSchema = new Schema({
  _id: { type: String, required: true }, // sha256(rawNonce) hex
  provider: { type: String, enum: ["apple"], required: true },
  createdAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
}, { collection: "auth_nonces", versionKey: false });
authNonceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthNonce = (mongoose.models.AuthNonce as mongoose.Model<any>) || mongoose.model("AuthNonce", authNonceSchema);
