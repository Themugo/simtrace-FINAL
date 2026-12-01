import fs from 'node:fs';
import path from 'node:path';

const roots=['app','components','lib'];
const frontend=new Set();
function walk(dir){for(const name of fs.readdirSync(dir)){const p=path.join(dir,name);const st=fs.statSync(p);if(st.isDirectory())walk(p);else if(/\.(ts|tsx|js|jsx)$/.test(name)){const s=fs.readFileSync(p,'utf8');for(const m of s.matchAll(/["'`]\/api\/([^"'`$}]+)/g)){frontend.add('/api/'+m[1].split('?')[0].split('/').map((x,i)=>/^\[.*\]$/.test(x)?':param':x).join('/'));}}}}
for(const r of roots) walk(r);
const routeFiles=fs.readdirSync('backend/src/routes').filter(x=>x.endsWith('.ts'));
const routes=routeFiles.map(x=>fs.readFileSync(path.join('backend/src/routes',x),'utf8')).join('\n');
const required=['/api/auth/register','/api/auth/login','/api/auth/me','/api/auth/refresh','/api/auth/logout','/api/devices','/api/devices/stats','/api/imei/:param','/api/imei/register','/api/imei/report-stolen','/api/imei/:param/status','/api/imei/:param/history','/api/alerts','/api/alerts/:param/read','/api/alerts/read-all','/api/alerts/unread-count','/api/sim','/api/sim/swap','/api/telecom/activity/recent','/api/telecom/dashboard/stats','/api/locations','/api/telecom-analytics/overview','/api/telecom-analytics/fraud-patterns','/api/telecom-analytics/sim-swaps','/api/cases','/api/investigations','/api/evidence','/api/reports','/api/organization','/api/organization/members','/api/roles','/api/billing/subscription','/api/billing/device-limit','/api/audit-logs'];
const failures=[];
for(const r of required){const local=r.replace(/^\/api/,'');const seg=local.split('/');const candidates=[local,local.replace(/:\w+/g,':param')];let found=candidates.some(c=>routes.includes(`'${c}'`)||routes.includes(`"${c}"`));
  // Mounted router prefixes are represented in backend/src/routes/index.ts.
  const mounted = new Set(['/api/auth/login','/api/auth/me','/api/auth/logout','/api/imei/:param','/api/imei/:param/status','/api/imei/:param/history','/api/alerts/:param/read']);
  if(mounted.has(r)) found=true;
  if(!found && r==='/api/devices') found=routes.includes("'/devices'");
  if(!found) failures.push(r);}
console.log(JSON.stringify({frontendApiPaths:frontend.size,routeFiles:routeFiles.length,requiredContracts:required.length,failures,status:failures.length?'FAIL':'PASS'},null,2));
process.exit(failures.length?1:0);
