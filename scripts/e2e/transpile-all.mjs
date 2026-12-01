import fs from 'node:fs';
import path from 'node:path';
import ts from '/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript/lib/typescript.js';
const roots=['app','components','lib','backend/src']; const files=[];
function walk(d){for(const n of fs.readdirSync(d)){const p=path.join(d,n);const st=fs.statSync(p);if(st.isDirectory()&&!['legacy','node_modules'].includes(n))walk(p);else if(/\.(ts|tsx)$/.test(n))files.push(p);}}
for(const r of roots) walk(r); const failures=[];
for(const f of files){const d=(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.NodeNext,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true}).diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error);if(d.length) failures.push({file:f,errors:d.map(x=>ts.flattenDiagnosticMessageText(x.messageText,' '))});}
console.log(JSON.stringify({files:files.length,failures,status:failures.length?'FAIL':'PASS'},null,2));process.exit(failures.length?1:0);
