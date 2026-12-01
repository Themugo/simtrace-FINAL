import fs from 'node:fs';
const read = (p) => fs.readFileSync(p, 'utf8');
const app = read('src/App.tsx');
const api = read('lib/api.ts');
const routes = read('backend/src/routes/index.ts');
const platform = read('backend/src/routes/platform-integration.routes.ts');
const checks = [
  ['telecom compatibility route has a registered lazy page', /const TelecomDashboardPage = lazy(?:Page)?\(/.test(app) && /PageComponent = TelecomDashboardPage/.test(app)],
  ['unified workspace API client exists', /platformWorkspace: \(\) => request\('\/api\/platform\/workspace'\)/.test(api)],
  ['platform integration router is mounted', /platformIntegrationRoutes/.test(routes) && /apiRouter\.use\("\/", platformIntegrationRoutes\)/.test(routes)],
  ['workspace route requires authentication and organization context', /router\.get\("\/platform\/workspace", authenticate, requireOrganization/.test(platform)],
  ['workspace snapshot uses canonical backend service', /getUnifiedWorkspaceSnapshot\(organizationId\)/.test(platform)],
];
const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({ checks: checks.map(([name, ok]) => ({ name, status: ok ? 'PASS' : 'FAIL' })), passed: checks.length - failed.length, failed: failed.length, status: failed.length ? 'FAIL' : 'PASS' }, null, 2));
if (failed.length) process.exitCode = 1;
