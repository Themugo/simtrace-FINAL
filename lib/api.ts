// lib/api.ts — centralized API client
const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('simtrace_token');
}

async function request(path: string, options: RequestInit = {}): Promise<any> {
  const token = getToken();
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...options, headers });
  } catch {
    // Network/CORS failure — the API was unreachable (not a wrong-password case).
    const err = new Error(`Cannot reach the SimTrace API at ${BASE}. On the deployed site, set NEXT_PUBLIC_API_URL to your backend URL and redeploy; ensure the backend is up and its ALLOWED_ORIGINS includes this site.`) as any;
    err.status = 0; err.network = true;
    throw err;
  }
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(data.error || data.message || `Request failed: ${res.status}`) as any;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // Auth
  register: (body: any) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: any) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => request('/api/auth/me'),
  resendVerification: () => request('/api/auth/resend-verification', { method: 'POST' }),
  sendSmsOtp: (destination: string, channel: string = 'sms') => request('/api/auth/verify/send', { method: 'POST', body: JSON.stringify({ destination, channel }) }),
  verifySmsOtp: (destination: string, code: string, channel: string = 'sms') => request('/api/auth/verify/check', { method: 'POST', body: JSON.stringify({ destination, code, channel }) }),

  // IMEI
  imeiLookup: (imei: string) => request(`/api/imei/${imei}`),
  registerDevice: (body: any) => request('/api/devices', { method: 'POST', body: JSON.stringify(body) }),
  updateStatus: (imei: string, status: string) => request(`/api/imei/${imei}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  // Devices
  myDevices: () => request('/api/devices'),
  deviceStats: () => request('/api/devices/stats'),
  deviceDetail: (id: string) => request(`/api/devices/${id}`),
  deleteDevice: (id: string) => request(`/api/devices/${id}`, { method: 'DELETE' }),

  // Alerts
  alerts: (params: Record<string, string> = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/api/alerts${q ? '?' + q : ''}`);
  },
  markRead: (id: string) => request(`/api/alerts/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => request('/api/alerts/read-all', { method: 'PATCH' }),
  unreadCount: () => request('/api/alerts/unread-count'),

  // Governed AI intelligence and human review
  aiCapabilities: () => request('/api/ai-intelligence/capabilities'),
  aiGovernance: () => request('/api/ai-intelligence/governance'),
  aiReviewHistory: (id: string) => request(`/api/ai-intelligence/analyses/${id}/reviews`),
  aiOverview: () => request('/api/ai-intelligence/overview'),
  aiAnalyses: () => request('/api/ai-intelligence/analyses'),
  createAIAnalysis: (body: any, idempotencyKey?: string, accessHeaders: Record<string, string> = {}) => request('/api/ai-intelligence/analyses', { method: 'POST', body: JSON.stringify(body), headers: { ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}), ...accessHeaders } }),
  aiReviewQueue: () => request('/api/ai-intelligence/reviews'),
  decideAIReview: (id: string, decision: string, notes: string) => request(`/api/ai-intelligence/reviews/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision, notes }) }),

  // Legacy AI endpoints
  triageAlerts: (limit?: number) => request('/api/ai/triage', { method: 'POST', body: JSON.stringify({ limit }) }),
  explainAlert: (alertId: string) => request('/api/ai/explain-alert', { method: 'POST', body: JSON.stringify({ alertId }) }),
  aiChat: (messages: any[]) => request('/api/ai/chat', { method: 'POST', body: JSON.stringify({ messages }) }),

  // Remote lock
  lockDevice: (id: string) => request(`/api/devices/${id}/lock`, { method: 'POST', body: JSON.stringify({}) }),
  unlockDevice: (id: string) => request(`/api/devices/${id}/unlock`, { method: 'POST', body: JSON.stringify({}) }),

  // Community
  sightings: () => request('/api/community/sightings'),
  submitSighting: (body: any) => request('/api/community/sightings', { method: 'POST', body: JSON.stringify(body) }),

  // Canonical organization-scoped unified platform workspace
  platformWorkspace: () => request('/api/platform/workspace'),

  // Commercial operations (canonical PostgreSQL ledger)
  commercialAccess: () => request('/api/commercial/access'),
  commercialOverview: () => request('/api/commercial/admin/overview'),
  commercialPlans: () => request('/api/commercial/organization/plans'),
  commercialSubscription: () => request('/api/commercial/organization/subscription'),
  commercialDeviceLimit: () => request('/api/commercial/organization/device-limit'),
  commercialBillingProfile: (body: any) => request('/api/commercial/organization/billing-profile', { method: 'PUT', body: JSON.stringify(body) }),
  commercialInvoices: () => request('/api/commercial/organization/invoices'),
  commercialPayments: () => request('/api/commercial/organization/payments'),
  commercialCheckout: (body: any) => request('/api/commercial/organization/checkout', { method: 'POST', body: JSON.stringify(body) }),

  // Token refresh
  refreshToken: () => request('/api/auth/refresh'),

  // Ad campaigns
  myAds: () => request('/api/ads/mine'),
  adStats: (id: string) => request(`/api/ads/${id}/stats`),
  createAd: (body: any) => request('/api/ads', { method: 'POST', body: JSON.stringify(body) }),

  // Phone repairer operating lifecycle
  repairerDashboard: (headers: Record<string, string> = {}) => request("/api/repairer/dashboard", { headers }),
  repairJobs: (params: Record<string, string> = {}, headers: Record<string, string> = {}) => { const q = new URLSearchParams(params).toString(); return request(`/api/repairer/repair-jobs${q ? `?${q}` : ""}`, { headers }); },
  createRepairJob: (body: any, headers: Record<string, string> = {}) => request("/api/repairer/repair-jobs", { method: "POST", body: JSON.stringify(body), headers }),
  repairJob: (id: string, headers: Record<string, string> = {}) => request(`/api/repairer/repair-jobs/${id}`, { headers }),
  attachRepairDeviceCheck: (id: string, body: any, headers: Record<string, string> = {}) => request(`/api/repairer/repair-jobs/${id}/device-check`, { method: 'POST', body: JSON.stringify(body), headers }),
  transitionRepairJob: (id: string, body: any, headers: Record<string, string> = {}) => request(`/api/repairer/repair-jobs/${id}/transition`, { method: "PATCH", body: JSON.stringify(body), headers }),
  saveRepairDiagnosis: (id: string, body: any, headers: Record<string, string> = {}) => request(`/api/repairer/repair-jobs/${id}/diagnosis`, { method: "POST", body: JSON.stringify(body), headers }),
  createRepairQuotation: (id: string, body: any, headers: Record<string, string> = {}) => request(`/api/repairer/repair-jobs/${id}/quotations`, { method: "POST", body: JSON.stringify(body), headers }),
  decideRepairQuotation: (id: string, body: any, headers: Record<string, string> = {}) => request(`/api/repairer/repair-jobs/${id}/quotation-decision`, { method: "POST", body: JSON.stringify(body), headers }),
  addRepairNote: (id: string, body: any, headers: Record<string, string> = {}) => request(`/api/repairer/repair-jobs/${id}/notes`, { method: "POST", body: JSON.stringify(body), headers }),

  // Insurer tenancy and security foundation (no claims or settlement activation)
  insuranceOrganizations: () => request('/api/insurance/organizations'),
  insuranceInvitations: () => request('/api/insurance/invitations'),
  insuranceFoundationStatus: (insurerOrganizationId: string) => request('/api/insurance/foundation/status', { headers: { 'x-insurer-organization-id': insurerOrganizationId } }),
  insuranceMembers: (insurerOrganizationId: string) => request('/api/insurance/members', { headers: { 'x-insurer-organization-id': insurerOrganizationId } }),
  insuranceInviteMember: (insurerOrganizationId: string, body: any) => request('/api/insurance/members/invitations', { method: 'POST', body: JSON.stringify(body), headers: { 'x-insurer-organization-id': insurerOrganizationId } }),
  insuranceMemberStatus: (insurerOrganizationId: string, membershipId: string, status: 'suspended' | 'revoked') => request(`/api/insurance/members/${membershipId}/status`, { method: 'PATCH', body: JSON.stringify({ status }), headers: { 'x-insurer-organization-id': insurerOrganizationId } }),
  insuranceIntegrations: (insurerOrganizationId: string) => request('/api/insurance/integrations', { headers: { 'x-insurer-organization-id': insurerOrganizationId } }),
  insuranceAudit: (insurerOrganizationId: string, limit = 100) => request(`/api/insurance/audit?limit=${limit}`, { headers: { 'x-insurer-organization-id': insurerOrganizationId } }),
  insuranceAuditVerify: (insurerOrganizationId: string) => request('/api/insurance/audit/verify', { headers: { 'x-insurer-organization-id': insurerOrganizationId } }),

  // Institutional governance and telecom integration lifecycle
  institutionalDashboard: () => request('/api/institutional/dashboard'),
  institutionalPartners: () => request('/api/institutional/partners'),
  createInstitutionalPartner: (body: any) => request('/api/institutional/partners', { method: 'POST', body: JSON.stringify(body) }),
  institutionalRequests: () => request('/api/institutional/requests'),
  institutionalScopes: () => request('/api/institutional/scopes'),

  // Legacy partner
  registerPartner: (body: any) => request('/api/partner/register', { method: 'POST', body: JSON.stringify(body) }),
  regenerateApiKey: (id: string) => request(`/api/partner/${id}/regenerate-key`, { method: 'POST', body: JSON.stringify({}) }),
  updateWebhook: (id: string, url: string) => request(`/api/partner/${id}/webhook`, { method: 'PATCH', body: JSON.stringify({ webhookUrl: url }) }),
  testWebhook: (id: string) => request(`/api/partner/${id}/webhook-test`, { method: 'POST', body: JSON.stringify({}) }),

  // Convenience REST helpers
  get: (path: string, headers?: Record<string, string>) => request(path, { headers }),
  post: (path: string, body: any, headers?: Record<string, string>) => request(path, { method: 'POST', body: JSON.stringify(body), headers }),
  postWithHeaders: (path: string, body: any, headers: Record<string, string>) => request(path, { method: 'POST', body: JSON.stringify(body), headers }),
  put: (path: string, body: any, headers?: Record<string, string>) => request(path, { method: 'PUT', body: JSON.stringify(body), headers }),
  patch: (path: string, body: any) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  patchWithHeaders: (path: string, body: any, headers: Record<string, string>) => request(path, { method: 'PATCH', body: JSON.stringify(body), headers }),
  del: (path: string) => request(path, { method: 'DELETE' }),
};

export function saveToken(token: string): void {
  localStorage.setItem('simtrace_token', token);
}

export function clearToken(): void {
  localStorage.removeItem('simtrace_token');
}
