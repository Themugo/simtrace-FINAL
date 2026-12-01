import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const failures = [];
const checks = [];
const exists = (p) => fs.existsSync(path.join(root, p));
const add = (name, ok, detail) => { checks.push({ name, status: ok ? 'PASS' : 'FAIL', detail }); if (!ok) failures.push({ name, detail }); };

add('Canonical architecture document', exists('docs/CANONICAL_ARCHITECTURE.md'), 'docs/CANONICAL_ARCHITECTURE.md must exist');
add('Node 22 declaration', (() => { try { const p=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')); return p.engines?.node === '22.x'; } catch { return false; } })(), 'root package.json engines.node must be 22.x');
add('Root dependency lockfile', exists('package-lock.json'), 'package-lock.json is required for reproducible npm ci builds');
add('Backend dependency lockfile', exists('backend/package-lock.json'), 'backend/package-lock.json must exist');
add('Canonical Docker development boundary', (() => { const s=fs.readFileSync(path.join(root,'docker-compose.yml'),'utf8'); return s.includes('postgres:') && s.includes('redis:') && !s.includes('mongo:'); })(), 'docker-compose.yml must not activate MongoDB');
add('No active Mongo/Mongoose runtime references', (() => {
  const dirs=['backend/src'];
  const bad=[];
  const walk=(dir)=>{for(const ent of fs.readdirSync(dir,{withFileTypes:true})){if(ent.name==='legacy'||ent.name==='node_modules'||ent.name==='dist') continue; const p=path.join(dir,ent.name); if(ent.isDirectory()) walk(p); else if(/\.(ts|tsx|js|jsx|json)$/.test(ent.name)){const s=fs.readFileSync(p,'utf8'); if(/mongoose|MONGO_URI|mongodb:\/\//.test(s)) bad.push(path.relative(root,p));}}};
  dirs.forEach(d=>walk(path.join(root,d))); return bad.length===0;
})(), 'active backend/src must not reference Mongo/Mongoose');
add('Backend source JS duplication removed', (() => {
  const js=[]; const walk=(dir)=>{for(const ent of fs.readdirSync(dir,{withFileTypes:true})){if(ent.name==='legacy'||ent.name==='node_modules'||ent.name==='dist') continue; const p=path.join(dir,ent.name); if(ent.isDirectory()) walk(p); else if(ent.name.endsWith('.js')) js.push(path.relative(root,p));}}; walk(path.join(root,'backend/src')); return js.length===0;
})(), 'backend/src should contain canonical TypeScript source only');
add('RepositoryBase centralized', (() => {
  const matches=[]; const walk=(dir)=>{for(const ent of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,ent.name); if(ent.isDirectory()) walk(p); else if(ent.name.endsWith('.ts')){const s=fs.readFileSync(p,'utf8'); if(s.includes('export abstract class RepositoryBase')) matches.push(path.relative(root,p));}}}; walk(path.join(root,'backend/src/repositories/domains')); return matches.length===1 && matches[0].endsWith('_base.ts');
})(), 'exactly one RepositoryBase implementation is expected');
add('Unified workspace route is protected', (() => { const s=fs.readFileSync(path.join(root,'backend/src/routes/platform-integration.routes.ts'),'utf8'); return s.includes('router.get("/platform/workspace", authenticate, requireOrganization') && s.includes('(req as OrganizationRequest).organizationId'); })(), 'workspace route must explicitly authenticate and derive organization context');
add('Unified workspace is API-backed', (() => { const s=fs.readFileSync(path.join(root,'src/integration/UnifiedWorkspace.tsx'),'utf8'); return s.includes('api.platformWorkspace()') && !s.includes('PLATFORM_MODULES.map'); })(), 'workspace UI must consume the canonical backend snapshot');

console.log(JSON.stringify({ phase:'U-02.7', checks, failures, status: failures.length ? 'BLOCKED' : 'PASS' }, null, 2));
process.exitCode = failures.length ? 1 : 0;
