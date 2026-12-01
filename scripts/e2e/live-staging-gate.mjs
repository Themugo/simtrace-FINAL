import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const api = (process.env.STAGING_API_URL || '').replace(/\/$/, '');
const web = (process.env.WEB_BASE_URL || '').replace(/\/$/, '');
const token = process.env.STAGING_ACCESS_TOKEN || '';
const secondToken = process.env.STAGING_SECOND_ORG_TOKEN || '';
const results = [];
const check = (name, ok, detail='') => { results.push({name,ok,detail}); console.log(`${ok?'PASS':'FAIL'} | ${name}${detail?` | ${detail}`:''}`); };
const block = (name, detail) => { results.push({name,ok:false,blocked:true,detail}); console.log(`BLOCKED | ${name} | ${detail}`); };

if (!api) block('STAGING_API_URL','Required for live API certification');
if (!web) block('WEB_BASE_URL','Required for browser certification');
if (!token) block('STAGING_ACCESS_TOKEN','Required for authenticated workflow certification');
if (!fs.existsSync(path.join(root,'backend','package-lock.json'))) check('Backend lockfile',false,'missing backend/package-lock.json'); else check('Backend lockfile',true);
if (!api || !web || !token) { console.log('\nLive staging gate cannot run until the required staging environment variables are supplied.'); process.exit(2); }

async function req(name, method, route, expected=[200,201,204], body, bearer=token) {
  try {
    const headers = {'Accept':'application/json'};
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    if (body !== undefined) { headers['Content-Type']='application/json'; }
    const r = await fetch(`${api}${route}`, {method, headers, body: body===undefined?undefined:JSON.stringify(body)});
    const text = await r.text();
    check(name, expected.includes(r.status), `HTTP ${r.status} ${text.slice(0,180)}`);
    let json=null; try { json=JSON.parse(text); } catch {}
    return {r,json,text};
  } catch (e) { check(name,false,e.message); return null; }
}

await req('API health','GET','/api/health',[200]);
await req('API readiness','GET','/api/ready',[200]);
const me = await req('Authenticated identity','GET','/api/auth/me',[200]);
const orgId = me?.json?.data?.organizationId || me?.json?.data?.user?.organizationId || process.env.STAGING_ORGANIZATION_ID || '';

// Read-only acceptance first. Mutation checks use unique certification data and can be disabled explicitly.
const readRoutes = [
  ['/api/devices','Devices'], ['/api/devices/stats','Device statistics'], ['/api/sims','SIMs'],
  ['/api/telecom/activity/recent','Telecom activity'], ['/api/telecom/dashboard/stats','Telecom dashboard'],
  ['/api/telecom-analytics/overview','Telecom analytics'], ['/api/telecom-analytics/fraud-patterns','Fraud patterns'],
  ['/api/telecom-analytics/sim-swaps','SIM swaps'], ['/api/intelligence/search?query=certification','Intelligence search'],
  ['/api/intelligence/graph','Intelligence graph'], ['/api/intelligence/timeline','Intelligence timeline'],
  ['/api/ai/risk','AI risk'], ['/api/ai/alerts','AI alerts'], ['/api/alerts','Alerts'],
  ['/api/audit-logs','Audit logs'], ['/api/audit-logs/statistics','Audit statistics'],
  ['/api/law-enforcement-cases','Cases'], ['/api/police/reports/recent','Reports'],
  ['/api/recovery/cases/my','Recovery'], ['/api/insurance/policies','Insurance policies'],
  ['/api/insurance/claims','Insurance claims'], ['/api/partner/me','Partner'], ['/api/ads/mine','Ads'],
  ['/api/notification-preferences','Notification preferences'], ['/api/billing/subscription','Subscription'],
  ['/api/billing/device-limit','Device limit']
];
for (const [route,label] of readRoutes) await req(`Authenticated read: ${label}`,'GET',route,[200,204]);

if (process.env.E2E_MUTATIONS === 'true') {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
  const reg = await req('E2E device registration','POST','/api/imei/register',[201],{imei:`35${suffix.replace(/\D/g,'').padEnd(12,'0').slice(0,12)}`,manufacturer:'SimTrace QA',model:'CERTIFICATION',serialNumber:`QA-${suffix}`});
  const device = reg?.json?.data?.device || reg?.json?.data || {};
  const deviceId = device.id || device._id;
  const imei = device.imei;
  if (imei) await req('E2E IMEI lookup','GET',`/api/imei/${imei}`,[200]);
  if (deviceId) {
    await req('E2E device detail','GET',`/api/devices/${deviceId}`,[200]);
    await req('E2E device status','PATCH',`/api/imei/${imei}/status`,[200],{status:'active'});
  }
} else {
  block('Mutation workflow execution','Set E2E_MUTATIONS=true only in an isolated staging tenant to execute write workflows');
}

if (secondToken) {
  const id = process.env.STAGING_CROSS_ORG_RESOURCE_ID;
  if (id) {
    const r = await req('Cross-organization resource isolation','GET',`/api/devices/${encodeURIComponent(id)}`,[403,404],undefined,secondToken);
    // req already records pass/fail; this branch exists to make the intended negative test explicit.
  } else block('Cross-organization isolation test','Set STAGING_CROSS_ORG_RESOURCE_ID to a resource owned by the first staging organization');
} else block('Cross-organization isolation test','Set STAGING_SECOND_ORG_TOKEN for two-organization RLS/authorization negative testing');

console.log('\nLIVE STAGING GATE SUMMARY');
const failures = results.filter(x=>!x.ok && !x.blocked);
const blocked = results.filter(x=>x.blocked);
console.log(`Passed: ${results.filter(x=>x.ok).length}`);
console.log(`Failed: ${failures.length}`);
console.log(`Blocked: ${blocked.length}`);
if (failures.length || blocked.length) process.exit(1);
console.log('LIVE STAGING CERTIFICATION: PASS');
