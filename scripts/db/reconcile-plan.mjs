#!/usr/bin/env node
/**
 * Reconciliation contract. This script intentionally does not delete or mutate MongoDB.
 * A production migration runner should provide source/target adapters and emit a signed report.
 */
const required = [
  'organizations','users','organization_memberships','cases','evidence','evidence_versions',
  'devices','sims','telecom_records','locations','alerts','investigations','reports','subscriptions','audit_events'
];
console.log('PostgreSQL reconciliation targets:', required.join(', '));
console.log('Required checks: row counts, organization coverage, FK integrity, unique business keys, evidence SHA-256 hashes, timestamp tolerances, and sampled record equality.');
