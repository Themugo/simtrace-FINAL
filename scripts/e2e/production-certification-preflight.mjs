import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const migrationsDir = path.join(root, 'supabase/migrations');
const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
const versions = new Map();
for (const file of files) {
  const version = file.match(/^(\d{14})_/ )?.[1];
  if (!version) continue;
  versions.set(version, [...(versions.get(version) || []), file]);
}
const duplicates = [...versions.entries()].filter(([, names]) => names.length > 1);
const nodeMajor = Number(process.versions.node.split('.')[0]);
// Read the declared runtime instead of hard-coding it, so the check follows engines.
const declaredEngine = String(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).engines?.node ?? '');
const declaredMajor = Number(declaredEngine.match(/\d+/)?.[0]);
const checks = [
  { name: 'all SQL migration filenames have a 14-digit version prefix', ok: files.every(f => /^\d{14}_.*\.sql$/.test(f)) },
  { name: 'migration versions are unique', ok: duplicates.length === 0, detail: duplicates.map(([v, names]) => `${v}: ${names.join(', ')}`).join('; ') },
  { name: `project Node major matches declared Node ${declaredEngine}`, ok: Number.isFinite(declaredMajor) && nodeMajor === declaredMajor, detail: `running Node ${process.versions.node}; project engines declare ${declaredEngine}` },
  { name: 'live payments remain disabled in production template', ok: /COMMERCIAL_LIVE_PAYMENTS_ENABLED=false/.test(fs.readFileSync(path.join(root, 'env.production.template'), 'utf8')) },
  { name: 'responsive Playwright certification suite exists', ok: fs.existsSync(path.join(root, 'e2e/responsive-certification.spec.ts')) },
  { name: 'mobile permission review removes broad SMS/telephony permissions', ok: !/READ_SMS|RECEIVE_SMS|READ_PHONE_STATE|READ_PHONE_NUMBERS/.test(fs.readFileSync(path.join(root, 'mobile/app.json'), 'utf8')) },
];
const failed = checks.filter(c => !c.ok);
console.log(JSON.stringify({ checks: checks.map(c => ({ name: c.name, status: c.ok ? 'PASS' : 'BLOCKED', ...(c.detail ? { detail: c.detail } : {}) })), passed: checks.length - failed.length, blocked: failed.length, status: failed.length ? 'BLOCKED' : 'PASS' }, null, 2));
if (failed.length) process.exitCode = 1;
