import fs from "node:fs";
import path from "node:path";
import ts from "/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript/lib/typescript.js";
const files = [
"backend/src/services/law-enforcement/sovereignty/authorityDataPlane.ts",
"backend/src/services/law-enforcement/sovereignty/providerBoundary.ts",
"backend/src/services/law-enforcement/sovereignty/authorityCrypto.ts",
"backend/src/services/law-enforcement/sovereignty/authorityObjectStorage.ts",
"backend/src/server.ts",
"backend/src/__tests__/sovereignty-boundary.test.ts",
];
let failed = 0;
for (const file of files) {
 const source = fs.readFileSync(file,"utf8");
 const result = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
 const errors = (result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error);
 console.log(`${errors.length ? "FAIL" : "PASS"} ${file} (${errors.length} syntax diagnostics)`);
 for (const e of errors) console.log(ts.flattenDiagnosticMessageText(e.messageText,"\n"));
 failed += errors.length;
}
console.log(`RESULT ${files.length-failed}/${files.length} files syntax-transpiled; diagnostics=${failed}`);
if (failed) process.exitCode=1;
