import fs from 'node:fs';
const page = fs.readFileSync('app/enterprise/page.tsx', 'utf8');
const users = fs.readFileSync('app/admin/users/page.tsx', 'utf8');
const platform = fs.readFileSync('app/admin/platform/page.tsx', 'utf8');
const business = fs.readFileSync('app/admin/business/page.tsx', 'utf8');
const customerSuccess = fs.readFileSync('app/admin/customer-success/page.tsx', 'utf8');
const checks = [
  ['enterprise governance page requires admin or super-admin authorization', /\["admin", "super_admin"\]/.test(page) && /router\.replace\("\/login"\)/.test(page)],
  ['fabricated passkey, trust-score, mTLS and compliance certification data is absent', !/YubiKey 5 NFC|deviceTrustScore|controlsPassed|100% COMPLIANT|lastAudit:|status: "CERTIFIED"/.test(page)],
  ['fabricated SS7/CEIR, law-enforcement and cloud spend records are absent', !/SS7_CEIR_BLACKLIST_BROADCAST|dci-officer-402|Cloud Run Containers|Gemini 1\.5 Flash|\$1,240/.test(page)],
  ['unconnected governance areas are explicitly labelled as not connected or not certified', /NOT CONNECTED/.test(page) && /NOT CERTIFIED/.test(page) && /NO SIEM FEED/.test(page)],
  ['admin user governance page requires privileged role and does not display synthetic accounts', /super_admin/.test(users) && /Authoritative user directory is not connected/.test(users) && !/Inspector Jane Doe|Agent Alex Smith|Supervisor John Tan/.test(users)],
  ['user provisioning and role mutation are disabled until the audited backend API is mounted', /will not provision users or change roles/.test(users)],

  ['Super Admin platform metrics load from the canonical PostgreSQL commercial overview', /api\.get\(\"\/api\/commercial\/admin\/overview\"\)/.test(platform) && /super_admin/.test(platform)],
  ['platform dashboard does not hardcode organization counts, revenue or uptime', !/totalOrgs:|activeSubscriptions:|mrr:|systemUptime:|Safaricom Intelligence Unit/.test(platform)],

  ['business intelligence page no longer displays synthetic MRR, ARR, churn or ROI values', /synthetic MRR, ARR, churn and ROI values/.test(business) && !/mrr: 42000|arr: 504000|churnRate: 2\.4/.test(business)],
  ['customer success page no longer displays in-memory sample organizations or health scores', /in-memory sample store/.test(customerSuccess) && /No customer success metrics are reported/.test(customerSuccess) && !/NorthStar Logistics|healthScore: 92/.test(customerSuccess)],

];
const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({ checks: checks.map(([name, ok]) => ({ name, status: ok ? 'PASS' : 'FAIL' })), passed: checks.length - failed.length, failed: failed.length, status: failed.length ? 'FAIL' : 'PASS' }, null, 2));
if (failed.length) process.exitCode = 1;
