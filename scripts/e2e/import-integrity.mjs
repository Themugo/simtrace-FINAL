import fs from 'node:fs'; import path from 'node:path';
const roots=['app','components','lib','backend/src']; const files=[];
function walk(d){for(const n of fs.readdirSync(d)){const p=path.join(d,n);const st=fs.statSync(p);if(st.isDirectory()&&!['legacy','node_modules'].includes(n))walk(p);else if(/\.(ts|tsx|js|jsx)$/.test(n))files.push(p);}}
for(const r of roots)walk(r);
const missing=[];
const resolve=(from,spec)=>{if(!spec.startsWith('.'))return true;let base=path.resolve(path.dirname(from),spec); if(/\.js$/.test(base)) base=base.slice(0,-3);for(const ext of ['','.ts','.tsx','.js','.jsx'])if(fs.existsSync(base+ext))return true;for(const ext of ['.ts','.tsx','.js','.jsx'])if(fs.existsSync(path.join(base,'index'+ext)))return true;return false;};
for(const f of files){const s=fs.readFileSync(f,'utf8');for(const m of s.matchAll(/(?:from\s+|import\(\s*)['\"]([^'\"]+)['\"]|require\(\s*['\"]([^'\"]+)['\"]\s*\)/g)){const spec=m[1]||m[2];if(spec&&spec.startsWith('.')&&!resolve(f,spec))missing.push({file:f,spec});}}
console.log(JSON.stringify({files:files.length,missing,status:missing.length?'FAIL':'PASS'},null,2));process.exit(missing.length?1:0);
