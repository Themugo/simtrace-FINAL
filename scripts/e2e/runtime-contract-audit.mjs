import fs from 'node:fs';
import path from 'node:path';

const roots = ['app', 'components', 'lib', 'src', 'services'];
const files = [];
function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|jsx)$/.test(name)) files.push(p);
  }
}
roots.forEach(walk);

const forbidden = [
  /import\.meta\.env\.VITE_API_URL\s*\|\|/g,
  /import\.meta\.env\.VITE_SOCKET_URL\s*\|\|/g,
  /https:\/\/api\.simtrace\.site/g,
  /https:\/\/simtrace\.site\/api\//g,
  /https:\/\/simtrace\.enterprise\.gov/g,
  /socket\.emit\(["']subscribe_device["']/g,
  /socket\.emit\(["']subscribe_all_admin["']/g,
];

const violations = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  for (const pattern of forbidden) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) violations.push({ file, pattern: pattern.source });
  }
}

const runtimeConfig = fs.existsSync('lib/runtimeConfig.ts');
const socketClient = fs.existsSync('lib/socketClient.ts') && fs.readFileSync('lib/socketClient.ts', 'utf8').includes('socket.io-client');
const trackRoute = fs.existsSync('backend/src/routes/application-workflow.routes.ts') && fs.readFileSync('backend/src/routes/application-workflow.routes.ts', 'utf8').includes('DEVICE_LOCATION_UPDATED');

const checks = [
  ['Shared runtime config exists', runtimeConfig],
  ['Socket client uses Socket.IO', socketClient],
  ['Device telemetry emits canonical location events', trackRoute],
  ['No stale runtime endpoint/event contracts', violations.length === 0],
];

for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}`);
if (violations.length) console.log(JSON.stringify(violations, null, 2));
console.log(`\n${checks.filter(([, ok]) => ok).length}/${checks.length} runtime contract checks passed.`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
