import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function key(): Buffer {
  const raw = process.env.LOCATION_ENCRYPTION_KEY || "";
  if (!/^[a-fA-F0-9]{64}$/.test(raw)) throw new Error("LOCATION_ENCRYPTION_KEY must be configured as 64 hexadecimal characters before location collection is enabled.");
  return Buffer.from(raw, "hex");
}
export function encryptCoordinates(latitude: number, longitude: number, extras: { altitudeM?: number; heading?: number; speedMps?: number } = {}) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const payload = { latitude, longitude, ...extras };
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return { coordinatesCiphertext: ciphertext.toString("base64"), coordinatesIv: iv.toString("base64"), coordinatesTag: cipher.getAuthTag().toString("base64") };
}
export function decryptCoordinates(ciphertext: string, iv: string, tag: string): { latitude:number; longitude:number; altitudeM?:number; heading?:number; speedMps?:number } {
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv,"base64"));
  decipher.setAuthTag(Buffer.from(tag,"base64"));
  const clear=Buffer.concat([decipher.update(Buffer.from(ciphertext,"base64")),decipher.final()]).toString("utf8");
  const parsed=JSON.parse(clear);
  if(typeof parsed.latitude!=="number"||typeof parsed.longitude!=="number") throw new Error("Encrypted location payload is invalid.");
  return parsed;
}
