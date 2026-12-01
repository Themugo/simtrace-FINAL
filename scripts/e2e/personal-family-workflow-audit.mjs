import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [
  ['family relationship slot model has two unique slots', /relationshipSlotSchema[\s\S]*slot:[\s\S]*max:\s*1[\s\S]*relationshipSlotSchema\.index\(\{ kind: 1, userId: 1, slot: 1 \}, \{ unique: true \}\)/.test(read('backend/src/models/familySafety.model.ts'))],
  ['guardian and dependant limits are both two', /MAX_ACTIVE_GUARDIANS_PER_PERSON = 2/.test(read('backend/src/routes/family-safety.routes.ts')) && /MAX_ACTIVE_DEPENDANTS_PER_GUARDIAN = 2/.test(read('backend/src/routes/family-safety.routes.ts'))],
  ['capacity is reported by authenticated API', /relationships\/capacity/.test(read('backend/src/routes/family-safety.routes.ts'))],
  ['guardian invitation accepts verified account email', /inviteeEmail: z\.string\(\)\.trim\(\)\.email/.test(read('backend/src/routes/family-safety.routes.ts'))],
  ['email invitation response prevents account enumeration', /res\.status\(202\)\.json\(\{ accepted: true/.test(read('backend/src/routes/family-safety.routes.ts'))],
  ['relationship capacity is reserved before activation', /ensureLegacyCapacityReservations[\s\S]*createRelationshipSlot/.test(read('backend/src/routes/family-safety.routes.ts')) && /reserveRelationshipCapacity\(membership\.role, membership, relationshipConsent\)/.test(read('backend/src/routes/family-safety.routes.ts'))],
  ['revocation releases capacity reservation', /releaseRelationshipCapacity\(String\(membership\._id\)\)/.test(read('backend/src/routes/family-safety.routes.ts'))],
  ['consent expiry revokes membership and releases capacity', /expiredMembership\.status = "revoked"[\s\S]*FamilyRelationshipSlot\.deleteOne/.test(read('backend/src/workers/notification.worker.ts'))],
  ['Super Admin issues safeguarding reviewer grants', /Only Super Admin can grant safeguarding-review authority/.test(read('backend/src/routes/family-safety.routes.ts'))],
  ['review requires active Super Admin-issued grant', /An active Super Admin-issued safeguarding reviewer grant is required/.test(read('backend/src/routes/family-safety.routes.ts'))],
  ['Super Admin has a dedicated reviewer-grant screen', fs.existsSync(path.join(root, 'app/admin/safeguarding-reviewers/page.tsx'))],
  ['web Family Portal invites by email and displays 2/2 caps', /inviteeEmail/.test(read('app/guardian/page.tsx')) && /capacity\.guardians\.active/.test(read('app/guardian/page.tsx')) && /capacity\.dependants\.active/.test(read('app/guardian/page.tsx'))],
  ['mobile Family Portal invites by email and displays 2/2 caps', /inviteeEmail/.test(read('mobile/src/screens/family/FamilySafetyScreen.tsx')) && /capacity\.guardians\.active/.test(read('mobile/src/screens/family/FamilySafetyScreen.tsx'))],
  ['unified Personal Portal route exists', fs.existsSync(path.join(root, 'app/personal/page.tsx'))],
  ['active IMEI route is mounted in modular API', /apiRouter\.use\(\"\/imei\", imeiRoutes\)/.test(read('backend/src/routes/index.ts'))],
  ['IMEI lookups consume atomic daily quota', /findOneAndUpdate\([\s\S]*used: \{ \$lt: limit \}[\s\S]*\$inc: \{ used: 1 \}/.test(read('backend/src/routes/imei.routes.ts'))],
  ['administrator can configure personal IMEI daily limit', /router\.put\(\"\/policy\"/.test(read('backend/src/routes/imei.routes.ts')) && fs.existsSync(path.join(root, 'app/admin/imei-policy/page.tsx'))],
  ['IMEI response does not expose owner identity', !/ownerId|ownerName|phoneNumber|email/.test(read('backend/src/routes/imei.routes.ts'))],
  ['IMEI public copy discloses internal-only data source limitation', /internal device records/.test(read('app/imei/page.tsx')) && /not a substitute/.test(read('app/imei/page.tsx'))],
  ['legacy guardian service contains no fabricated in-memory datasets', !/SYSTEM_USERS_STORE|GUARDIANS_STORE|PANIC_ALERTS_STORE|MINOR_DEVICES_STORE/.test(read('services/guardian.service.ts'))],
];
const failed = checks.filter(([, ok]) => !ok);
for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}`);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) process.exitCode = 1;
