import { InMemoryTestKeyProvider, encryptAuthorityData, decryptAuthorityData } from '../../backend/src/services/law-enforcement/sovereignty/authorityCrypto.ts';
import { validateAuthorityObjectKey, requireAuthorityStorage } from '../../backend/src/services/law-enforcement/sovereignty/authorityObjectStorage.ts';
import { createProviderTelemetryEvent, assertProviderEnvironmentIsolated } from '../../backend/src/services/law-enforcement/sovereignty/providerBoundary.ts';
import { issueCanonicalReference, verifyCanonicalReference, validateCanonicalResolutionRequest } from '../../backend/src/services/law-enforcement/sovereignty/canonicalReference.ts';

let passed = 0;
function check(name, condition) { if (!condition) throw new Error(`FAIL ${name}`); passed += 1; console.log(`PASS ${name}`); }
const secret = 'test-only-secret-material-with-at-least-32-bytes';
const reference = issueCanonicalReference({ kind: 'INCIDENT', sourceSystem: 'simtrace-core', sourceVersion: 'v1', expiresAt: new Date(Date.now() + 60_000), signingSecret: secret });
check('opaque reference signature verifies', verifyCanonicalReference(reference, secret));
check('tampered reference is rejected', !verifyCanonicalReference({ ...reference, sourceVersion: 'v2' }, secret));
validateCanonicalResolutionRequest({ reference, authorityId: 'authority', caseId: 'case', officerId: 'officer', assignmentId: 'assignment', purpose: 'DEVICE_RECOVERY', requestedAttributes: ['make', 'model'] });
check('case-scoped request purpose and attribute allowlist accepts approved request', true);
let purposeDenied = false; try { validateCanonicalResolutionRequest({ reference, authorityId: 'authority', caseId: 'case', officerId: 'officer', assignmentId: 'assignment', purpose: 'GENERAL_LOOKUP', requestedAttributes: ['ownerEmail'] }); } catch { purposeDenied = true; }
check('unauthorized purpose and owner attribute are rejected', purposeDenied);
const keyProvider = new InMemoryTestKeyProvider(); const clear = Buffer.from('synthetic authority test payload');
const envelope = await encryptAuthorityData(keyProvider, clear, 'test-only');
check('test-only AES-256-GCM envelope round-trips', (await decryptAuthorityData(keyProvider, envelope, 'test-only')).equals(clear));
let pathDenied = false; try { validateAuthorityObjectKey('../private'); } catch { pathDenied = true; }
check('object-key traversal is rejected', pathDenied);
let missingStorageDenied = false; try { requireAuthorityStorage(); } catch { missingStorageDenied = true; }
check('missing authority storage adapter fails closed', missingStorageDenied);
const event = createProviderTelemetryEvent({ eventId: 'event_123456', eventType: 'availability', occurredAt: new Date().toISOString(), deploymentId: 'provider-test', softwareVersion: '1.0.0', attributes: { cpuPercent: 10 } });
check('provider telemetry accepts allowlisted technical metrics', event.attributes?.cpuPercent === 10);
let telemetryDenied = false; try { createProviderTelemetryEvent({ eventId: 'event_123457', eventType: 'technical_error', occurredAt: new Date().toISOString(), deploymentId: 'provider-test', softwareVersion: '1.0.0', attributes: { ownerEmail: 'person@example.com' } }); } catch { telemetryDenied = true; }
check('provider telemetry rejects personal/sensitive fields', telemetryDenied);
let envDenied = false; try { assertProviderEnvironmentIsolated({ AUTHORITY_MONGO_URI: 'mongodb://authority-secret' }); } catch { envDenied = true; }
check('provider runtime rejects authority database credentials', envDenied);
console.log(`RESULT ${passed}/10 synthetic smoke checks passed; no real KMS, storage, database or network was contacted.`);
