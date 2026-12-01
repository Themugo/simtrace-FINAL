/**
 * SIMTRACE installation identity for the mobile app (protocol v1, see backend
 * src/services/enrollment/crypto.ts). Private keys live in Android Keystore / iOS Secure
 * Enclave via the local native module; this file never sees private key material.
 */
import * as SecureStore from "expo-secure-store";
import { canonicalRequest, keyIdFromSpki, proofOfPossessionPayload } from "./installationProtocol";
import native, { isAvailable, type KeyStorage } from "../../modules/simtrace-installation-identity";

const RECORD_KEY = (userId: string) => `simtrace_installation_${userId.replace(/[^A-Za-z0-9_-]/g, "")}`;

export interface InstallationRecord {
  installationId: string;
  keyAlias: string;
  keyId: string;
  storage: KeyStorage;
  appAttestKeyId?: string;
}

export const nativeIdentityAvailable = isAvailable;
export { canonicalRequest, keyIdFromSpki, proofOfPossessionPayload };

function requireNative() {
  if (!native) throw new Error("Secure installation keys need the SIMTRACE app build (not Expo Go).");
  return native;
}

export async function loadInstallation(userId: string): Promise<InstallationRecord | null> {
  const raw = await SecureStore.getItemAsync(RECORD_KEY(userId));
  return raw ? (JSON.parse(raw) as InstallationRecord) : null;
}

export async function saveInstallation(userId: string, record: InstallationRecord): Promise<void> {
  await SecureStore.setItemAsync(RECORD_KEY(userId), JSON.stringify(record));
}

export async function forgetInstallation(userId: string): Promise<void> {
  const record = await loadInstallation(userId);
  if (record && native) await native.deleteKey(record.keyAlias).catch(() => undefined);
  await SecureStore.deleteItemAsync(RECORD_KEY(userId));
}

export async function generateInstallationKey(alias: string): Promise<{ publicKeySpki: string; storage: KeyStorage; keyId: string }> {
  const result = await requireNative().generateKey(alias, true);
  return { ...result, keyId: keyIdFromSpki(result.publicKeySpki) };
}

export async function signWithInstallationKey(alias: string, payload: string): Promise<string> {
  return requireNative().sign(alias, payload);
}

export async function signedHeaders(record: InstallationRecord, method: string, path: string, body: string): Promise<Record<string, string>> {
  const n = requireNative();
  const timestamp = String(Date.now());
  const nonce = await n.randomNonce(18);
  const canonical = canonicalRequest({ method, path, installationId: record.installationId, keyId: record.keyId, timestamp, nonce, body });
  const headers: Record<string, string> = {
    "X-Simtrace-Installation": record.installationId,
    "X-Simtrace-Key-Id": record.keyId,
    "X-Simtrace-Timestamp": timestamp,
    "X-Simtrace-Nonce": nonce,
    "X-Simtrace-Signature": await n.sign(record.keyAlias, canonical),
  };
  if (record.appAttestKeyId && n.appAttestAssertion) headers["X-Simtrace-App-Assertion"] = await n.appAttestAssertion(record.appAttestKeyId, canonical);
  return headers;
}
