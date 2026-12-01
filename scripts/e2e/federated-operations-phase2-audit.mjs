import fs from 'node:fs'; import path from 'node:path';
const root=process.cwd(); const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const model=read('backend/src/models/federation/phase2Models.ts'); const crypto=read('backend/src/services/federation/crypto.service.ts'); const delivery=read('backend/src/services/federation/delivery.service.ts'); const routes=read('backend/src/routes/federation.routes.ts'); const index=read('backend/src/routes/index.ts'); const app=read('backend/src/app.ts'); const authority=read('backend/src/authority.server.ts');
const checks=[
['membership tenant key unique',model.includes('membershipSchema.index({ participantId: 1, userId: 1 }, { unique: true })')],
['membership lifecycle states',model.includes('invited')&&model.includes('terminated')],
['public key only key model',model.includes('publicKeyPem: { type: String, required: true, select: false }')],
['private keys not persisted in model',!model.includes('privateKeyPem')],
['Ed25519 canonical payload',crypto.includes('canonicalFederationPayload')&&crypto.includes('Ed25519')],
['signature verification',crypto.includes('verifyFederationSignature')],
['development key helper explicitly labelled',crypto.includes('Development-only helper')],
['delivery idempotency unique',model.includes('deliverySchema.index({ sourceParticipantId: 1, idempotencyKey: 1 }, { unique: true })')],
['delivery retry bounded',delivery.includes('attempts >= event.maxAttempts')],
['delivery exponential backoff',delivery.includes('2 ** Math.min(attempts, 12)')],
['delivery expiry enforced',delivery.includes('MESSAGE_EXPIRED')],
['delivery signature checked',delivery.includes('verifyFederationSignature')],
['owner-only resource registration',routes.includes('Personal participants may register only owner-controlled participating devices')],
['owner verified device search',routes.includes('ownershipVerificationStatus:"verified"')],
['search pending before dispatch',routes.includes('No participant has been queried yet')],
['participant key approval gated',routes.includes('/governance/keys/:keyId/approve')],
['governance aggregate only',routes.includes('aggregate metadata only; no participant operational payloads')],
['federation router mounted',index.includes('apiRouter.use("/federation", federationRoutes)')],
['authority app remains separate',!app.includes('authority')&&authority.includes('AUTHORITY_DATA_PLANE_READY')],
['no legacy law enforcement route mounted',!index.includes('law-enforcement.routes')],
];
let failed=0; for(const [name,ok] of checks){console.log(`${ok?'PASS':'FAIL'} ${name}`);if(!ok)failed++;} console.log(`Federated operations Phase 2 static audit: ${checks.length-failed}/${checks.length}`); if(failed)process.exit(1);
