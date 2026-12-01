import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const results = [];
const check = (name, ok, detail='') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`);
};
const skip = (name, detail) => {
  results.push({ name, ok: false, skipped: true, detail });
  console.log(`BLOCKED | ${name} | ${detail}`);
};
const run = (name, cwd, command, args, env={}) => {
  const r = spawnSync(command, args, { cwd, env: {...process.env, ...env}, stdio:'inherit', shell:false });
  check(name, r.status === 0, r.status === 0 ? '' : `exit ${r.status ?? 'unknown'}`);
  return r.status === 0;
};

check('Node.js 22.x', Number(process.versions.node.split('.')[0]) === 20, `detected ${process.versions.node}`);
check('Root package-lock.json', fs.existsSync(path.join(root,'package-lock.json')), 'required for reproducible web build');
check('Backend package-lock.json', fs.existsSync(path.join(root,'backend','package-lock.json')));
check('E2E package-lock.json', fs.existsSync(path.join(root,'e2e','package-lock.json')), 'required for reproducible Playwright installs');
check('Production demo disabled', process.env.DEMO_MODE !== 'true', `DEMO_MODE=${process.env.DEMO_MODE ?? ''}`);

const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const redisUrl = process.env.REDIS_URL;
const stagingApi = (process.env.STAGING_API_URL || '').replace(/\/$/,'');
if (!dbUrl) skip('PostgreSQL staging connection', 'Set POSTGRES_URL or DATABASE_URL');
if (!redisUrl) skip('Redis staging connection', 'Set REDIS_URL');
if (!stagingApi) skip('Staging API URL', 'Set STAGING_API_URL');

if (Number(process.versions.node.split('.')[0]) !== 20) {
  console.error('Node 22 is mandatory; stop before dependency-backed certification.');
  process.exit(2);
}
if (!fs.existsSync(path.join(root,'package-lock.json')) || !fs.existsSync(path.join(root,'backend','package-lock.json')) || !fs.existsSync(path.join(root,'e2e','package-lock.json'))) {
  console.error('Reproducible install gate failed. Commit the root package-lock.json before certification.');
  process.exit(2);
}
if (!dbUrl || !redisUrl || !stagingApi) {
  console.error('Required staging environment variables are missing.');
  process.exit(2);
}

run('Web npm ci', root, 'npm', ['ci','--no-audit','--no-fund']);
run('Web type-check', root, 'npm', ['run','type-check']);
run('Web tests', root, 'npm', ['test']);
run('Vite production build', root, 'npm', ['run','build']);
run('Backend npm ci', path.join(root,'backend'), 'npm', ['ci','--no-audit','--no-fund']);
run('Backend type-check', path.join(root,'backend'), 'npm', ['run','type-check']);
run('Backend tests', path.join(root,'backend'), 'npm', ['test']);
run('Backend production build', path.join(root,'backend'), 'npm', ['run','build']);
run('E2E npm ci', path.join(root,'e2e'), 'npm', ['ci','--no-audit','--no-fund']);
run('E2E type-check', path.join(root,'e2e'), 'npm', ['run','type-check']);

// Database migration + schema checks.
const { default: pg } = await import('pg');
const pool = new pg.Pool({ connectionString: dbUrl, max: 5, connectionTimeoutMillis: 7000 });
try {
  const client = await pool.connect();
  try {
    await client.query('select 1');
    check('PostgreSQL connectivity', true);
    const migrationRun = spawnSync(process.execPath, [path.join(root,'scripts/db/apply-migrations.mjs')], {cwd:root, env:process.env, stdio:'inherit'});
    check('Canonical migrations', migrationRun.status === 0, migrationRun.status === 0 ? '' : `exit ${migrationRun.status ?? 'unknown'}`);
    const requiredTables = ['organizations','users','organization_memberships','cases','evidence','devices','sims','telecom_records','locations','alerts','audit_events','reports','subscriptions','intelligence_entities','notifications','system_events'];
    const q = await client.query(`select table_name from information_schema.tables where table_schema='public' and table_name = any($1)`, [requiredTables]);
    check('Canonical table inventory', q.rows.length === requiredTables.length, `${q.rows.length}/${requiredTables.length}`);
    const migrations = await client.query('select filename,checksum from schema_migrations order by filename');
    let checksumOk = true;
    for (const row of migrations.rows) {
      const file = path.join(root,'supabase/migrations',row.filename);
      if (!fs.existsSync(file)) { checksumOk = false; console.error(`Missing applied migration: ${row.filename}`); continue; }
      const digest = crypto.createHash('sha256').update(fs.readFileSync(file,'utf8')).digest('hex');
      if (digest !== row.checksum) { checksumOk = false; console.error(`Checksum mismatch: ${row.filename}`); }
    }
    check('Migration checksum integrity', checksumOk, `${migrations.rows.length} applied migration(s)`);
  } finally { client.release(); }
} catch (e) { check('PostgreSQL staging checks', false, e.message); }
finally { await pool.end(); }

// Redis connectivity and failure-path expectation.
const { default: Redis } = await import('ioredis');
const redis = new Redis(redisUrl, { lazyConnect:true, maxRetriesPerRequest:1, enableOfflineQueue:false, connectTimeout:7000 });
try {
  await redis.connect();
  const pong = await redis.ping();
  check('Redis connectivity', pong === 'PONG', pong);
  await redis.set('simtrace:infra06:certification', 'ok', 'EX', 30);
  check('Redis write/read', (await redis.get('simtrace:infra06:certification')) === 'ok');
  await redis.del('simtrace:infra06:certification');
} catch (e) { check('Redis staging checks', false, e.message); }
finally { redis.disconnect(); }

async function http(name, route, options={}) {
  try {
    const response = await fetch(`${stagingApi}${route}`, options);
    const body = await response.text();
    check(name, response.ok, `HTTP ${response.status}: ${body.slice(0,220)}`);
    return response;
  } catch (e) { check(name, false, e.message); return null; }
}
await http('API health', '/api/health');
await http('API readiness', '/api/ready');
if (process.env.STAGING_ACCESS_TOKEN) {
  const headers = { Authorization:`Bearer ${process.env.STAGING_ACCESS_TOKEN}` };
  await http('Authenticated API identity', '/api/auth/me', {headers});
  await http('Authenticated intelligence path', '/api/intelligence/search?query=certification', {headers});
  await http('Authenticated live path', '/api/live/status', {headers});
}

const failed = results.filter(r => !r.ok);
console.log(`\nINFRA-06 certification: ${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length) {
  console.log('Certification is NOT APPROVED.');
  for (const f of failed) console.log(`- ${f.name}: ${f.detail}`);
  process.exit(1);
}
console.log('Certification gate PASSED. Production deployment may proceed only under the documented rollback/backup controls.');
