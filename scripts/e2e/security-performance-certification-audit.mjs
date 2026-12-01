import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const checks = [];
const add = (name, pass, detail = '') => checks.push({ name, status: pass ? 'PASS' : 'FAIL', detail });

const modularAuth = read('backend/src/middleware/auth.middleware.ts');
add('active modular authentication loads the persisted account', /User\.findById\(userId\)/.test(modularAuth));
add('active modular authentication delegates disabled-account checks to persisted facts', /evaluatePersistedAccount/.test(modularAuth) && /account_disabled/.test(read('backend/src/security/authenticationFacts.ts')));
add('active modular authentication checks persisted token version', /evaluatePersistedAccount/.test(modularAuth) && /tokenVersion !== tokenVersionFromJwt/.test(read('backend/src/security/authenticationFacts.ts')));
add('active modular authorization uses persisted role, not JWT role', /role: decision.role/.test(modularAuth) && /role: typeof persisted.role/.test(read('backend/src/security/authenticationFacts.ts')));

const legacyAuth = read('backend/middleware/auth.ts');
add('both active authentication paths require a persisted session identifier', /persisted session-backed token is required/.test(modularAuth) && /persisted session-backed token is required/.test(legacyAuth));
add('legacy AuthService cannot mint non-persisted bearer tokens', /Session-backed token issuance is required/.test(read('backend/src/services/auth.service.ts')));
add('personal account middleware rejects legacy x-api-key authentication', /API-key authentication is not supported for personal account routes/.test(legacyAuth) && !/User\.findOne\(\{ apiKey: key \}\)/.test(legacyAuth));
const authTests = read('backend/__tests__/modular-auth.test.ts');
add('regression tests cover role demotion, suspended account, token-version revocation and legacy API-key rejection', ['stale privileged JWT claim', 'suspended persisted account', 'persisted token version changes', 'legacy plaintext user API key'].every((x) => authTests.includes(x)));

const securityWorkflow = read('.github/workflows/security.yml');
add('security workflow is reusable and invoked by pull-request CI', /workflow_call:/.test(securityWorkflow) && /pull_request:/.test(read('.github/workflows/ci.yml')));
add('security workflow audits development and production dependencies', /npm audit --audit-level=high/.test(securityWorkflow) && !/--production/.test(securityWorkflow));
add('security workflow includes repository secret scanning and CodeQL', /gitleaks\/gitleaks-action/.test(securityWorkflow) && /github\/codeql-action\/analyze/.test(securityWorkflow));
const ci = read('.github/workflows/ci.yml');
add('production deployment depends on the security workflow', /security:\s+name: Security and supply-chain gates/.test(ci) && /needs: \[frontend, backend, security, e2e, backend-container\]/.test(ci));

const mobileConfig = read('mobile/app.config.js');
add('production mobile builds require explicit HTTPS API and socket endpoints', /Production mobile builds require EXPO_PUBLIC_API_URL/.test(mobileConfig) && /api\.protocol !== "https:"/.test(mobileConfig));
const k6Stress = read('k6/api-stress-test.js');
const k6Load = read('k6/load-test.js');
for (const [name, content] of [['stress', k6Stress], ['load', k6Load]]) {
  add(`${name} test requires explicit staging authorization, target URL and production-host rejection`, /TARGET !== 'staging'/.test(content) && /ALLOW !== 'true'/.test(content) && /const API_BASE = __ENV\.API_BASE_URL;/.test(content) && content.includes('simtrace\\.site') && content.includes('onrender\\.com') && /Non-local staging load-test targets must use HTTPS/.test(content));
  add(`${name} test requires a synthetic authenticated token and caps concurrency`, /API_AUTH_TOKEN/.test(content) && /MAX_VUS > 250/.test(content));
  add(`${name} test targets mounted health and authenticated device endpoints`, /\/api\/health/.test(content) && /\/api\/devices/.test(content) && !/\/api\/imei\/check/.test(content));
}

const environment = read('backend/src/config/environment.ts');
const compose = read('docker-compose.production.yml');
add('production environment requires TLS-protected PostgreSQL ledger configuration', /Production requires POSTGRES_URL/.test(environment) && /sslmode=/.test(environment));
add('production Compose passes a required PostgreSQL URL', /POSTGRES_URL: \$\{POSTGRES_URL:\?/.test(compose));
add('backend startup verifies the PostgreSQL ledger connection when configured', /if \(env\.POSTGRES_URL\) await connectPostgres\(\)/.test(read('backend/src/server.ts')));
add('production environment validation has explicit PostgreSQL TLS and trusted-proxy tests', read('backend/__tests__/environment-security.test.ts').includes('requires a TLS-protected PostgreSQL commercial ledger') && read('backend/__tests__/environment-security.test.ts').includes('bounded proxy hop count'));
const activeSecurity = read('backend/src/middleware/security.middleware.ts');
const legacyHardening = read('backend/middleware/securityHardening.ts');
const app = read('backend/src/app.ts');
add('active API backend enables Helmet Content Security Policy', /helmet\(\{/.test(activeSecurity) && !/contentSecurityPolicy: false/.test(activeSecurity));
add('active API backend configures a bounded trusted-proxy hop count before rate limiting', app.includes('app.set(\"trust proxy\", env.TRUST_PROXY_HOPS)') && environment.includes('TRUST_PROXY_HOPS: raw.TRUST_PROXY_HOPS ?? (isProduction ? 1 : 0)'));
add('legacy Redis throttling and abuse detection fail closed when unavailable', /RATE_LIMIT_SERVICE_UNAVAILABLE/.test(legacyHardening) && /ABUSE_DETECTION_UNAVAILABLE/.test(legacyHardening) && !/next\(\); \/\/ Fail open/.test(legacyHardening));
add('legacy CSRF middleware rejects unsafe methods until a session-bound verifier exists', /CSRF_VERIFICATION_UNAVAILABLE/.test(legacyHardening) && !/if \(!csrfToken\)/.test(legacyHardening));
add('production MongoDB Compose uses a database-scoped application account, not root', /MONGO_APP_USER/.test(compose) && /authSource=simtrace/.test(compose) && !/MONGO_URI: mongodb:\/\/\$\{MONGO_ROOT_USER/.test(compose));
add('MongoDB bootstrap provisions only readWrite on the SIMTRACE application database', read('mongo-init/01-create-app-user.sh').includes("roles: [{role: 'readWrite', db: 'simtrace'}]"));
add('production MongoDB healthcheck waits for the scoped application identity', /authenticationDatabase simtrace/.test(compose) && /MONGO_APP_USER/.test(compose));

const failures = checks.filter((x) => x.status === 'FAIL');
const report = { audit: 'security-performance-certification', checks: checks.length, passed: checks.length - failures.length, failed: failures.length, results: checks, status: failures.length ? 'FAIL' : 'PASS' };
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exit(1);
