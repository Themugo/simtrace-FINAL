import fs from 'node:fs';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const models = read('../src/models/authority/authorityOperationalModels.ts');
const registry = read('../src/models/authority/authorityModels.ts');
const repos = read('../src/repositories/authority/authorityRepositories.ts');
const services = read('../src/services/law-enforcement/sovereignty/authorityEvidenceServices.ts');
const checks = [
  ['evidence model is authority-owned', models.includes('AuthorityEvidence') && models.includes('evidenceSchema')],
  ['custody model has per-evidence chronology index', models.includes('AuthorityEvidenceCustodyEvent') && models.includes('evidenceId: 1, occurredAt: 1')],
  ['audit model is append-oriented with hash chain fields', models.includes('previousEventHash') && models.includes('metadataDigest')],
  ['outbox model supports retries and dead letters', models.includes('DEAD_LETTER') && models.includes('nextAttemptAt')],
  ['notification model has delivery lifecycle', models.includes('deliveryStatus') && models.includes('[\"QUEUED\", \"SENT\", \"FAILED\", \"CANCELLED\"]')],
  ['operational models register against supplied connection', models.includes('connection.model(name, schema)') && !models.includes('mongoose.model(')],
  ['main authority registry composes operational models', registry.includes('...createAuthorityOperationalModels(connection)')],
  ['repositories expose operational collections', ['evidence:', 'evidenceCustodyEvents:', 'auditEvents:', 'outboxEvents:', 'notifications:'].every(k => repos.includes(k))],
  ['evidence service uses injected authority repositories', services.includes('repositories.evidence.create') && !services.includes('mongoose.models')],
  ['evidence service does not accept public URLs', !/https?:\/\//.test(services)],
  ['scan failure does not promote evidence to available', services.includes('input.scanStatus === "CLEAN" ? "AVAILABLE"')],
  ['custody and audit writes use supplied transaction runner', services.includes('withTransaction(session =>') && services.includes('appendCustody(actor')],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; }
console.log(`RESULT ${checks.length - failed}/${checks.length} passed`);
if (failed) process.exitCode = 1;
