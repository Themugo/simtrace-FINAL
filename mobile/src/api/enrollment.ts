/** Device enrollment API for the mobile app. Levels and statuses come only from the server. */
import { Platform } from "react-native";
import axios from "axios";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import native from "../../modules/simtrace-installation-identity";
import {
  generateInstallationKey, loadInstallation, proofOfPossessionPayload, saveInstallation, signedHeaders, signWithInstallationKey, type InstallationRecord,
} from "../services/installationIdentity";

const API_URL: string = Constants.expoConfig?.extra?.apiUrl || "http://localhost:4000/api";
const API_PATH_PREFIX = new URL(API_URL).pathname.replace(/\/$/, ""); // e.g. "/api" — signatures cover the full server path
const PLAY_CLOUD_PROJECT_NUMBER = Number(Constants.expoConfig?.extra?.playIntegrityCloudProjectNumber || 0);
const APP_VERSION: string = Constants.expoConfig?.version || "1.0.0";

const http = axios.create({ baseURL: API_URL, timeout: 30000, headers: { "X-Client-Platform": "mobile" } });

async function authHeaders(): Promise<Record<string, string>> {
  const token = await SecureStore.getItemAsync("authToken");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function call<T = any>(method: "GET" | "POST" | "PUT", path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const raw = body === undefined ? undefined : JSON.stringify(body);
  const response = await http.request({
    method, url: path, data: raw, transformRequest: [(data) => data],
    headers: { "Content-Type": "application/json", ...(await authHeaders()), ...extra },
  });
  return response.data as T;
}

async function signed<T = any>(record: InstallationRecord, method: "POST" | "PUT", path: string, body: unknown = {}): Promise<T> {
  const raw = JSON.stringify(body);
  return call<T>(method, path, body, await signedHeaders(record, method, `${API_PATH_PREFIX}${path}`, raw));
}

/** Shared with the recovery-network client: session-authenticated and installation-signed calls. */
export { call as authenticatedCall, signed as signedInstallationCall };

export async function enrollThisDevice(userId: string, device: { manufacturer?: string; model?: string; osVersion?: string }) {
  let record = await loadInstallation(userId);
  if (!record) {
    const platform = Platform.OS === "ios" ? "ios" : "android";
    const begun = await call("POST", "/enrollment/installations", { platform, appVersion: APP_VERSION, ...device });
    const installationId: string = begun.installation.installationId;
    const keyAlias = `inst-${installationId}`;
    const key = await generateInstallationKey(keyAlias);
    const challenge: string = begun.challenge.challenge;
    await call("POST", `/enrollment/installations/${installationId}/key`, {
      publicKey: key.publicKeySpki,
      storageClaim: key.storage,
      challenge,
      proofSignature: await signWithInstallationKey(keyAlias, proofOfPossessionPayload(installationId, "installation_registration", challenge, key.keyId)),
    });
    record = { installationId, keyAlias, keyId: key.keyId, storage: key.storage };
    await saveInstallation(userId, record);
  }
  const status = await signed(record, "POST", "/enrollment/consumer/start", {});
  return { record, status };
}

/** Platform attestation. Returns the server's verdict; the app never decides the outcome itself. */
export async function attestThisDevice(userId: string, record: InstallationRecord) {
  const challenge = await signed(record, "POST", `/enrollment/installations/${record.installationId}/challenges`, { purpose: "attestation" });
  if (!native) throw new Error("Native identity module unavailable");
  if (Platform.OS === "android") {
    if (!PLAY_CLOUD_PROJECT_NUMBER) throw new Error("Play Integrity is not configured in this build.");
    const integrityToken = await native.requestIntegrityToken(PLAY_CLOUD_PROJECT_NUMBER, challenge.binding.requestHash);
    return signed(record, "POST", "/enrollment/consumer/attestation", { challenge: challenge.challenge, integrityToken });
  }
  if (!(await native.appAttestSupported()) || !native.appAttestGenerateKey || !native.appAttestAttestKey) {
    throw new Error("App Attest is not supported on this device. Enrollment continues without platform integrity.");
  }
  const appAttestKeyId = record.appAttestKeyId ?? await native.appAttestGenerateKey();
  const attestationObject = await native.appAttestAttestKey(appAttestKeyId, challenge.binding.clientDataHash);
  const result = await signed(record, "POST", "/enrollment/consumer/attestation", { challenge: challenge.challenge, appAttestKeyId, attestationObject });
  if (result.outcome === "verified") await saveInstallation(userId, { ...record, appAttestKeyId });
  return result;
}

export const mobileEnrollmentApi = {
  status: (installationId: string) => call("GET", `/enrollment/installations/${installationId}`),
  captureImei: (record: InstallationRecord, value: string, captureMethod: "manual_entry" | "camera_barcode", details: { make?: string; model?: string }) =>
    signed(record, "POST", "/enrollment/consumer/identifiers", { identifierType: "imei1", value, captureMethod, idempotencyKey: `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, ...details }),
  reportCapabilities: (record: InstallationRecord, items: unknown[]) => signed(record, "PUT", "/enrollment/consumer/capabilities", { items }),
  complete: (record: InstallationRecord) => signed(record, "POST", "/enrollment/consumer/complete", {}),
  acceptAssignment: (record: InstallationRecord, assignmentId: string) => signed(record, "POST", `/enrollment/enterprise/assignments/${assignmentId}/accept`, {}),
  revoke: (installationId: string, reason: string) => call("POST", `/enrollment/installations/${installationId}/revoke`, { reason }),
};
