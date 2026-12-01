import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'docs', 'INFRA-13-CERTIFICATION-REPORT.json');
const requiredOperator = ['STAGING_API_URL','WEB_BASE_URL','STAGING_ACCESS_TOKEN'];
const requiredServer = ['POSTGRES_URL','REDIS_URL'];
const result = {
  phase: 'INFRA-13',
  generatedAt: new Date().toISOString(),
  status: 'BLOCKED',
  stages: {},
  blockers: [],
};

result.stages['13A_Node20'] = {
  status: Number(process.versions.node.split('.')[0]) === 20 ? 'PASS' : 'BLOCKED',
  detectedNode: process.versions.node,
  required: '22.x'
};

for (const [name, file] of [['web','package-lock.json'],['backend','backend/package-lock.json'],['e2e','e2e/package-lock.json']]) {
  result.stages[`13A_${name}_lockfile`] = { status: fs.existsSync(path.join(root,file)) ? 'PASS' : 'BLOCKED', file };
}

for (const key of requiredOperator) {
  if (!process.env[key]) result.blockers.push(`Operator input missing: ${key}`);
}
result.stages['13C_13H_live_environment'] = {
  status: result.blockers.length ? 'BLOCKED' : 'READY',
  operatorInputsPresent: requiredOperator.every(k => Boolean(process.env[k])),
  serverSecretsMustBeConfigured: requiredServer,
};

result.stages['13I'] = { status: 'NOT_CERTIFIED_UNTIL_LIVE_GATES_PASS' };
fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(`Wrote ${out}`);
console.log(`INFRA-13 report status: ${result.status}`);
