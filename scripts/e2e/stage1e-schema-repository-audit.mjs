import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
const root = path.resolve(process.cwd());
const schemaFiles = [
  'backend/src/models/lawEnforcementGovernance.schema.ts',
  'backend/src/models/lawEnforcementOfficer.schema.ts',
  'backend/src/models/policeInvestigationCase.schema.ts',
];
const failures = [];
for (const file of schemaFiles) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  if (/mongoose\.(model|models|connection|connect|createConnection|startSession)/.test(source)) failures.push(`${file}: global mongoose side effect`);
  if (/\bmongoose\.model\s*\(/.test(source)) failures.push(`${file}: global model registration`);
  if (!/from\s+["']mongoose["']/.test(source)) failures.push(`${file}: missing Mongoose schema import`);
}
const registry = fs.readFileSync(path.join(root, 'backend/src/models/authority/authorityModels.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
if (!/createAuthorityModels\(connection:\s*Connection\)/.test(registry)) failures.push('Authority model factory does not accept an explicit connection');
if (/mongoose\.(models|connection|model)\b/.test(registry)) failures.push('Authority model factory uses a global Mongoose registry/connection');
if (!/connection\.model\(/.test(registry)) failures.push('Authority model factory does not register against supplied connection');
const repos = fs.readFileSync(path.join(root, 'backend/src/repositories/authority/authorityRepositories.ts'), 'utf8');
if (!/createAuthorityRepositories\(models:\s*AuthorityModels\)/.test(repos)) failures.push('Authority repository factory does not receive AuthorityModels');
const services = fs.readFileSync(path.join(root, 'backend/src/services/law-enforcement/sovereignty/authorityServices.ts'), 'utf8');
if (!/createAuthorityServices\(repositories:\s*AuthorityRepositories\)/.test(services)) failures.push('Authority services do not receive injected repositories');
if (!services.includes('repositories.investigationCases.findOne') || !services.includes('repositories.officerIdentities.findOne')) failures.push('Authority service methods do not execute repository calls');
if (!fs.existsSync(path.join(root, 'backend/src/__tests__/stage1e-authority-service-injection.test.ts'))) failures.push('Authority service injection test missing');
if (!/createMongoAuthorityRepository\(models\.PoliceInvestigationCase\)/.test(repos)) failures.push('Investigation case repository is not wired to authority model');
const summary = { schemaModulesChecked: schemaFiles.length, failures, passed: failures.length === 0 };
console.log(JSON.stringify(summary, null, 2));
if (failures.length) process.exitCode = 1;
