import fs from 'node:fs';
const routes = {
  'app/dpi-platform/page.tsx': '/ecosystem',
  'app/global-ecosystem/page.tsx': '/ecosystem',
  'app/capabilities/page.tsx': '/ecosystem',
  'app/ai-assistant/page.tsx': '/ai-center',
  'app/developer/page.tsx': '/ecosystem',
  'app/developers/page.tsx': '/ecosystem',
  'app/sdk/page.tsx': '/ecosystem',
  'app/developer/forensic-sdk/page.tsx': '/ecosystem',
  'app/marketplace/page.tsx': '/pricing',
  'app/blockchain-ledger/page.tsx': '/admin/audit-logs',
  'app/world/page.tsx': '/ecosystem',
  'app/docs/page.tsx': '/ecosystem',
  'app/scp/page.tsx': '/enterprise',
  'app/corporation/page.tsx': '/enterprise',
  'app/communications/page.tsx': '/alerts',
  'app/ecosystem-platform/page.tsx': '/ecosystem',
  'app/secp/page.tsx': '/enterprise',
  'app/law-enforcement-compliance/page.tsx': '/compliance',
  'app/stos/page.tsx': '/trust-platform',
  'app/device-dna/page.tsx': '/devices',
  'app/telecom-analytics/page.tsx': '/ecosystem',
  'app/geoint/page.tsx': '/location',
  'app/operations/page.tsx': '/admin',
  'app/operations/live/page.tsx': '/alerts',
  'app/operations/map/page.tsx': '/location',
};
const checks = Object.entries(routes).map(([file, target]) => [
  `${file} is disabled until external integration is verified`,
  fs.existsSync(file) && new RegExp(`redirect\\(\\"${target.replaceAll('/', '\\/')}\\"\\)`).test(fs.readFileSync(file, 'utf8')),
]);
checks.push(['legacy API key service fails closed instead of returning in-memory credentials', /API_KEY_RUNTIME_NOT_CONFIGURED/.test(fs.readFileSync('services/apiGateway.service.ts', 'utf8')) && !/st_live_/.test(fs.readFileSync('services/apiGateway.service.ts', 'utf8'))]);
checks.push(['legacy webhook service does not simulate successful deliveries', /WEBHOOK_RUNTIME_NOT_CONFIGURED/.test(fs.readFileSync('services/webhook.service.ts', 'utf8')) && !/statusCode: 200/.test(fs.readFileSync('services/webhook.service.ts', 'utf8'))]);
checks.push(['legacy external integration and bulk import service fail closed', /DATA_IMPORT_RUNTIME_NOT_CONFIGURED/.test(fs.readFileSync('services/integrations.service.ts', 'utf8')) && !/Safaricom Core Network Telemetry Feed|INTEGRATIONS_STORE|MARKETPLACE_STORE/.test(fs.readFileSync('services/integrations.service.ts', 'utf8'))]);
checks.push(['unverified forensic SDK simulator is removed from source', !fs.existsSync('components/ForensicSdkGuide.tsx')]);
checks.push(['legacy case report workspace redirects to persisted recovery workflow', /redirect\(\"\/recovery\"\)/.test(fs.readFileSync('app/cases/[id]/reports/page.tsx', 'utf8'))]);
checks.push(['app/dashboard/page.tsx routes admins to admin and ordinary users to the canonical personal portal without synthetic operations data', /router\.replace\(\"\/admin\"\)/.test(fs.readFileSync('app/dashboard/page.tsx', 'utf8')) && /router\.replace\(\"\/personal\"\)/.test(fs.readFileSync('app/dashboard/page.tsx', 'utf8')) && !/OperationsRoom/.test(fs.readFileSync('app/dashboard/page.tsx', 'utf8'))]);
const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({ checks: checks.map(([name, ok]) => ({ name, status: ok ? 'PASS' : 'FAIL' })), passed: checks.length - failed.length, failed: failed.length, status: failed.length ? 'FAIL' : 'PASS' }, null, 2));
if (failed.length) process.exitCode = 1;

