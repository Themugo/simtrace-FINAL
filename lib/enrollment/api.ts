/**
 * Enrollment API client for the web app. Every status shown in the UI comes from these
 * backend responses; the client never computes or asserts enrollment levels itself.
 */
import {
  clearIdentity, createKeyPair, exportPublicKey, loadIdentity, proofOfPossessionPayload, saveIdentity, signedHeaders, signPayload, type StoredIdentity,
} from './installationIdentity';

const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export class EnrollmentApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

function token(): string | null {
  return typeof window === 'undefined' ? null : localStorage.getItem('simtrace_token');
}

async function call<T = any>(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}, rawBody?: string): Promise<T> {
  const serialized = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...extraHeaders },
    body: serialized,
  }).catch(() => { throw new EnrollmentApiError('Cannot reach the SIMTRACE API.', 0, 'NETWORK'); });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new EnrollmentApiError(data.error || data.message || `Request failed (${response.status})`, response.status, data.code || data.errorCode);
  return data as T;
}

async function signed<T = any>(identity: StoredIdentity, method: string, path: string, body: unknown = {}): Promise<T> {
  const raw = JSON.stringify(body);
  return call<T>(method, path, undefined, await signedHeaders(identity, method, path, raw), raw);
}

export interface Requirement { level: string; key: string; label: string; satisfied: boolean; detail?: string }
export interface EnrollmentStatus {
  enrollment: { enrollmentId: string; track: string; status: string; level: string; completedAt?: string } | null;
  level: string;
  cappedBy?: string;
  requirements: Requirement[];
  outstanding: Requirement[];
  installation: any;
  device: { deviceId: string; make?: string; model?: string; deviceName?: string; status: string; ownershipVerificationStatus?: string } | null;
  integrity: { provider?: string; outcome: string; reasons?: string[]; verifiedAt?: string; expiresAt?: string };
  identity: Array<{ identifierType: string; maskedValue: string; captureMethod: string; provenanceAuthority: string; verificationStatus: string; authoritativeVerification: string; capturedAt: string }>;
  authoritativeIdentifierVerification: string;
  capabilities: Array<{ capability: string; platformSupport: string; permissionState: string; consentState: string; purpose: string; changedAt: string; availabilityReason?: string }>;
  securityEvents: Array<{ id: string; type: string; category: string; explanation: string; recommendedResponse: string; resolutionState: string; occurredAt: string }>;
  protection: Array<{ feature: string; label: string; available: boolean; reason?: string }>;
  lastSuccessfulSecurityCheck?: string;
}

/** Full web enrollment of this browser: begin → key with proof of possession → start enrollment. */
export async function enrollThisBrowser(userId: string, device: { appVersion: string; osVersion?: string; manufacturer?: string; model?: string }): Promise<{ identity: StoredIdentity; status: EnrollmentStatus }> {
  let identity = await loadIdentity(userId);
  if (!identity) {
    identity = { userId, installationId: null, keyPair: await createKeyPair(), createdAt: new Date().toISOString() };
    await saveIdentity(identity);
  }
  if (!identity.installationId) {
    const begun = await call('POST', '/api/enrollment/installations', { platform: 'web', ...device });
    const installationId: string = begun.installation.installationId;
    const { spkiBase64, keyId } = await exportPublicKey(identity.keyPair);
    const challenge: string = begun.challenge.challenge;
    await call('POST', `/api/enrollment/installations/${installationId}/key`, {
      publicKey: spkiBase64,
      storageClaim: 'web_crypto_non_extractable',
      challenge,
      proofSignature: await signPayload(identity.keyPair, proofOfPossessionPayload(installationId, 'installation_registration', challenge, keyId)),
    });
    identity = { ...identity, installationId };
    await saveIdentity(identity);
  }
  const status = await signed<EnrollmentStatus>(identity, 'POST', '/api/enrollment/consumer/start', {});
  return { identity, status };
}

export async function currentIdentity(userId: string): Promise<StoredIdentity | null> {
  return loadIdentity(userId);
}

export const enrollmentApi = {
  status: (installationId: string) => call<EnrollmentStatus>('GET', `/api/enrollment/installations/${installationId}`),
  installations: () => call<any[]>('GET', '/api/enrollment/installations'),
  captureIdentifier: (identity: StoredIdentity, input: { identifierType: 'imei1' | 'imei2' | 'serial_number'; value: string; captureMethod: 'manual_entry' | 'camera_barcode'; make?: string; model?: string; deviceName?: string }) =>
    signed(identity, 'POST', '/api/enrollment/consumer/identifiers', { ...input, idempotencyKey: `web-${crypto.randomUUID()}` }),
  reportCapabilities: (identity: StoredIdentity, items: unknown[]) => signed(identity, 'PUT', '/api/enrollment/consumer/capabilities', { items }),
  withdrawConsent: (installationId: string, capability: string) => call('POST', `/api/enrollment/capabilities/${capability}/withdraw`, { installationId }),
  complete: (identity: StoredIdentity) => signed<EnrollmentStatus>(identity, 'POST', '/api/enrollment/consumer/complete', {}),
  revoke: async (installationId: string, reason: string, userId?: string) => {
    const result = await call('POST', `/api/enrollment/installations/${installationId}/revoke`, { reason });
    if (userId) {
      const local = await loadIdentity(userId);
      if (local?.installationId === installationId) await clearIdentity(userId);
    }
    return result;
  },
  verifyLedger: (installationId: string) => call<{ valid: boolean; length: number; brokenAt?: number }>('GET', `/api/enrollment/installations/${installationId}/ledger/verify`),
  events: () => call<any[]>('GET', '/api/enrollment/security/events'),
  acknowledge: (eventId: string, note: string) => call('POST', `/api/enrollment/security/events/${eventId}/acknowledge`, { note }),
  // Enterprise
  myOrganizations: () => call<Array<{ id: string; name: string; verified: boolean; active: boolean; role: string }>>('GET', '/api/enterprise/organizations'),
  orgDashboard: (orgId: string) => call('GET', `/api/enterprise/organizations/${orgId}/devices`),
  setPolicy: (orgId: string, policy: unknown) => call('PUT', `/api/enterprise/organizations/${orgId}/policy`, policy),
  enrollManaged: (orgId: string, input: unknown) => call('POST', `/api/enterprise/organizations/${orgId}/devices`, input),
  lifecycle: (orgId: string, assignmentId: string, action: string, note?: string) => call('POST', `/api/enterprise/organizations/${orgId}/assignments/${assignmentId}/lifecycle`, { action, ...(note ? { note } : {}) }),
  reassign: (orgId: string, assignmentId: string, toUserId: string, note?: string) => call('POST', `/api/enterprise/organizations/${orgId}/assignments/${assignmentId}/reassign`, { toUserId, ...(note ? { note } : {}) }),
  compliance: (orgId: string, assignmentId: string) => call('GET', `/api/enterprise/organizations/${orgId}/assignments/${assignmentId}/compliance`),
  resolveOrgEvent: (orgId: string, eventId: string, resolution: string, note: string) => call('POST', `/api/enterprise/organizations/${orgId}/security-events/${eventId}/resolve`, { resolution, note }),
  // Platform oversight
  adminOverview: () => call('GET', '/api/admin/enrollment/overview'),
  adminEvents: (query = '') => call<any[]>('GET', `/api/admin/enrollment/security-events${query}`),
  adminResolve: (eventId: string, resolution: string, note: string) => call('POST', `/api/admin/enrollment/security-events/${eventId}/resolve`, { resolution, note }),
};

/** Luhn check for immediate client feedback only. The server re-validates; this is never authoritative. */
export function imeiFormatHint(value: string): { ok: boolean; message: string } {
  const digits = value.replace(/[\s-]/g, '');
  if (!/^\d*$/.test(digits)) return { ok: false, message: 'An IMEI contains digits only.' };
  if (digits.length !== 15) return { ok: false, message: `${digits.length}/15 digits` };
  let sum = 0;
  for (let i = 0; i < 15; i += 1) {
    let d = Number(digits[i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0 ? { ok: true, message: 'Format looks valid — the server will confirm.' } : { ok: false, message: 'Check digit does not match. Re-check the number.' };
}
