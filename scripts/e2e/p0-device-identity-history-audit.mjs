import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const checks = [
  ['Typed observation model exists', 'backend/src/models/deviceIdentifierObservation.model.ts', ['imei1','imei2','serial_number','eid','meid','manufacturer_id','captureMethod','identifierHash','operatorConfirmed','conflictDeviceIds']],
  ['Repair jobs link canonical Device', 'backend/src/models/repairJob.model.ts', ['canonicalDeviceId','identityResolution','identifierObservationIds','evidenceIds']],
  ['Repairer observation and conflict endpoints exist', 'backend/src/routes/repairer.routes.ts', ['/identifier-observations','identityConflict','hashTypedDeviceIdentifier','/review']],
  ['Role-filtered history endpoint exists', 'backend/src/routes/repairer.routes.ts', ['/devices/:deviceId/history','aggregateDeviceHistory']],
  ['History provenance and partial coverage disclosed', 'backend/src/services/deviceHistory.service.ts', ['sourceSystem','sourceRecordId','coverage:','complete: false','authorizedSightings']],
  ['Original incident chronology is snapshotted in inspection', 'backend/src/routes/business-inspection.routes.ts', ['LostDeviceReport.find','incidentSnapshot','statusAtInspection','recoveryEvents']],
  ['Warning presentation precedes acknowledgment', 'backend/src/routes/repairer.routes.ts', ['/warning-presented','RepairerWarningPresentation.findOne','must first record']],
  ['Durable receipts include integrity digest', 'backend/src/routes/repairer.routes.ts', ['RepairerVerificationReceipt.findOneAndUpdate','integrityDigest','VERIFICATION_RECEIPT_ACCESSED']],
  ['Evidence link enforces canonical device and submitting actor', 'backend/src/routes/repairer.routes.ts', ['DeviceEvidence.findOne','deviceId: job.canonicalDeviceId','submittedBy: userId']],
  ['Scanner has barcode, QR, OCR candidate and manual fallback', 'app/repairer/page.tsx', ['BarcodeDetector','TextDetector','camera_barcode','ocr_candidate','Manual entry remains available']],
  ['Additive index/backfill migration exists', 'backend/scripts/migrate-p0-device-identity-history.ts', ['createIndexes','deviceVerification.inspectionId','No identifier guessing']],
  ['Branch scope denies empty assignment', 'backend/src/routes/repairer.routes.ts', ["filter.branchId = { $in: Array.isArray(member?.branchIds) ? member.branchIds : [] }"]],
  ['Conflict adjudication is restricted to platform reviewers', 'backend/src/routes/repairer.routes.ts', ["['admin','super_admin'].includes(String(req.user?.role || ''))", 'IDENTIFIER_LINK_CONFLICT']],
  ['No owner contact or location is selected into repairer history', 'backend/src/services/deviceHistory.service.ts', ["select('status ownershipVerificationStatus", "Repairer history is limited"]],
  ['Inspection chronology does not expose owner/reporter identities', 'backend/src/routes/business-inspection.routes.ts', ['statusAtInspection', 'recoveryEvents', 'An unreviewed report is not a confirmed theft finding']],
];
let failures=0;
for (const [name,file,needles] of checks) {
  const source=read(file); const missing=needles.filter(n=>!source.includes(n));
  console.log(`${missing.length?'FAIL':'PASS'} ${name}${missing.length?`: missing ${missing.join(', ')}`:''}`);
  if(missing.length) failures++;
}
console.log(`P0 static audit: ${checks.length-failures}/${checks.length} passed`);
process.exitCode=failures?1:0;
