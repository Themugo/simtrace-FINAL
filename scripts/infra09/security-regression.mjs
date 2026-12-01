import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
const checks=[
 ['authorization middleware','backend/src/security/authorization.middleware.ts'],
 ['security policy','backend/src/security/policy.ts'],
 ['audit integrity','backend/src/security/audit-integrity.ts'],
 ['audit middleware','backend/src/security/audit.middleware.ts'],
 ['INFRA-09 migration','supabase/migrations/20260917045000_infra09_security_compliance.sql'],
];
const failures=checks.filter(([,p])=>!fs.existsSync(path.join(root,p))).map(([n])=>n);
const secretPatterns=[/sk_live_[A-Za-z0-9]+/g,/AKIA[0-9A-Z]{16}/g,/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g];
function walk(dir){let out=[]; for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name); if(e.isDirectory()&&!['node_modules','dist','.git'].includes(e.name)) out=out.concat(walk(p)); else if(/\.(ts|tsx|js|mjs|sql|yml|yaml|json)$/.test(e.name)) out.push(p);} return out;}
for(const file of walk(root)){const text=fs.readFileSync(file,'utf8'); for(const re of secretPatterns) if(re.test(text)) failures.push(`possible committed secret: ${path.relative(root,file)}`);}
console.log(JSON.stringify({checks:checks.length,failures,status:failures.length?'FAIL':'PASS'},null,2)); process.exitCode=failures.length?1:0;
