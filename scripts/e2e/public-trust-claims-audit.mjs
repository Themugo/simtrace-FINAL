import fs from 'node:fs';
const trust = fs.readFileSync('app/trust-center/page.tsx', 'utf8');
const ecosystem = fs.readFileSync('app/ecosystem/page.tsx', 'utf8');
const compliance = fs.readFileSync('app/compliance/page.tsx', 'utf8');
const dashboard = fs.readFileSync('app/compliance/dashboard/page.tsx', 'utf8');
const platform = fs.readFileSync('app/trust-platform/page.tsx', 'utf8');
const enterprise = fs.readFileSync('app/enterprise/page.tsx', 'utf8');
const checks = [
  ['trust center explicitly states no external security certification is claimed', /No SOC 2, ISO 27001/.test(trust) && /does not represent a security certification/.test(trust)],
  ['trust center does not claim a numerical uptime SLA', !/99\.9%|99\.99%|uptime guarantee|SLA:/.test(trust)],
  ['ecosystem distinguishes source implementation from provider onboarding', /ENGINEERING PRESENT — SANDBOX NOT CERTIFIED/.test(ecosystem) && /does not mean SIMTRACE has production access/.test(ecosystem)],
  ['ecosystem makes no direct carrier subscriber-location or SS7 access claim', /No subscriber-location, call or SMS-content API access is claimed/.test(ecosystem) && !/SS7_BLACKLIST_BROADCAST/.test(ecosystem)],
  ['ecosystem contains no fabricated partner trust scores or usage volumes', !/trustScore|downloads:|completedTransfers|890000|14200/.test(ecosystem)],
  ['compliance page distinguishes engineering safeguards from legal/tax approval', /not a legal opinion, tax opinion or independent compliance certification/.test(compliance)],
  ['compliance page does not claim KRA eTIMS or SOC/ISO certification', /No KRA-certified eTIMS integration is claimed/.test(compliance) && /No SOC 2, ISO 27001/.test(compliance)],
  ['compliance dashboard contains no synthetic audit rows or integrity percentages', !/Inspector Jane Doe|TOP_SECRET|1,240 documents|100% VERIFIED|1248/.test(dashboard)],
  ['trust platform does not fabricate ownership, fraud-exchange or certification records', !/Alice W\.|USR-88102|JUB-2026-99|FIX-901|Ed25519-0x|358912104928104/.test(platform)],
  ['enterprise governance page is admin-protected and labels unconnected systems', /super_admin/.test(enterprise) && /NOT CONNECTED/.test(enterprise) && /NOT CERTIFIED/.test(enterprise)],
];
const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({ checks: checks.map(([name, ok]) => ({ name, status: ok ? 'PASS' : 'FAIL' })), passed: checks.length - failed.length, failed: failed.length, status: failed.length ? 'FAIL' : 'PASS' }, null, 2));
if (failed.length) process.exitCode = 1;
