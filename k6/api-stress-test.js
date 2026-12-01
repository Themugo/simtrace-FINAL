// Controlled SIMTRACE API stress profile. Never targets production by default.
import http from 'k6/http';
import { check, sleep } from 'k6';

const API_BASE = __ENV.API_BASE_URL;
const AUTH_TOKEN = __ENV.API_AUTH_TOKEN;
const TARGET = __ENV.SIMTRACE_LOAD_TEST_TARGET;
const ALLOW = __ENV.ALLOW_NON_PRODUCTION_LOAD_TEST;
const MAX_VUS = Number(__ENV.MAX_VUS || 100);

if (TARGET !== 'staging' || ALLOW !== 'true') {
  throw new Error('Refusing load test: set SIMTRACE_LOAD_TEST_TARGET=staging and ALLOW_NON_PRODUCTION_LOAD_TEST=true after confirming an isolated non-production target.');
}
if (!API_BASE || !AUTH_TOKEN) {
  throw new Error('Set API_BASE_URL to the isolated staging API and API_AUTH_TOKEN to a dedicated synthetic test account token.');
}
const targetUrl = new URL(API_BASE);
if (!['http:', 'https:'].includes(targetUrl.protocol) || targetUrl.username || targetUrl.password) {
  throw new Error('API_BASE_URL must be a valid HTTP(S) URL without embedded credentials.');
}
if (!['localhost', '127.0.0.1'].includes(targetUrl.hostname) && targetUrl.protocol !== 'https:') {
  throw new Error('Non-local staging load-test targets must use HTTPS.');
}
if (/(^|\.)simtrace\.site$|(^|\.)simtrace\.co\.ke$|(^|\.)onrender\.com$/i.test(targetUrl.hostname)) {
  throw new Error('Refusing to load-test a known SIMTRACE production hostname; use an isolated staging hostname.');
}
if (!Number.isInteger(MAX_VUS) || MAX_VUS < 1 || MAX_VUS > 250) {
  throw new Error('MAX_VUS must be an integer between 1 and 250 for this controlled profile.');
}

export const options = {
  stages: [
    { duration: '30s', target: Math.min(10, MAX_VUS) },
    { duration: '1m', target: Math.min(50, MAX_VUS) },
    { duration: '1m', target: MAX_VUS },
    { duration: '2m', target: MAX_VUS },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<1000'],
    http_req_failed: ['rate<0.05'],
  },
};

const headers = { Authorization: `Bearer ${AUTH_TOKEN}`, Accept: 'application/json' };

export default function () {
  const health = http.get(`${API_BASE}/api/health`);
  check(health, { 'health endpoint returns 200': (r) => r.status === 200 });

  const devices = http.get(`${API_BASE}/api/devices`, { headers, tags: { endpoint: 'devices.list' } });
  check(devices, { 'authenticated device list returns 200': (r) => r.status === 200 });
  sleep(1);
}
