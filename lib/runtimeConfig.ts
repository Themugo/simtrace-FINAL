/** Browser runtime configuration shared by REST and Socket.IO clients. */
function normalizeBase(value: string): string {
  return value.trim().replace(/\/$/, '');
}

function browserOrigin(): string {
  return typeof window !== 'undefined' ? window.location.origin : '';
}

const configuredApi = typeof import.meta.env.VITE_API_URL === 'string'
  ? import.meta.env.VITE_API_URL.trim()
  : '';
const configuredSocket = typeof import.meta.env.VITE_SOCKET_URL === 'string'
  ? import.meta.env.VITE_SOCKET_URL.trim()
  : '';

// Development keeps the local backend convenience. Production never falls back
// to a hard-coded SimTrace host; deployment must provide VITE_API_URL/VITE_SOCKET_URL
// or the same-origin backend arrangement will be used.
export const API_BASE_URL = normalizeBase(
  configuredApi || (import.meta.env.DEV ? 'http://localhost:4000' : browserOrigin())
);

export const SOCKET_BASE_URL = normalizeBase(
  configuredSocket || API_BASE_URL
);

export function requireConfiguredApiUrl(): void {
  if (import.meta.env.PROD && !configuredApi) {
    console.warn('[SimTrace] VITE_API_URL is not configured; using same-origin API fallback.');
  }
}
