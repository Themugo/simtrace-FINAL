#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
const required = ['POSTGRES_URL'];
const missing = required.filter(k => !process.env[k]);
if (missing.length) { console.error(`DR drill blocked: missing ${missing.join(', ')}`); process.exit(2); }
console.log('INFRA-08 controlled recovery drill');
console.log('1. Create a disposable staging database/clone.');
console.log('2. Run backup-postgres.sh against the clone.');
console.log('3. Restore into a separate disposable target with RESTORE_CONFIRM=YES.');
console.log('4. Run migrations and repository smoke tests.');
console.log('5. Verify row counts, constraints, RLS isolation, and application readiness.');
console.log('6. Record RTO/RPO and destroy disposable targets.');
