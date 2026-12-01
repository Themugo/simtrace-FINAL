import fs from 'node:fs';
import assert from 'node:assert/strict';
const read=(p)=>fs.readFileSync(new URL(`../../${p}`,import.meta.url),'utf8');
const index=read('backend/src/routes/index.ts');
const route=read('backend/src/routes/personal-safety.routes.ts');
const family=read('backend/src/routes/family-safety.routes.ts');
const model=read('backend/src/models/personalSafety.model.ts');
const prefs=read('app/personal/preferences/page.tsx');
const emergency=read('app/personal/emergency/page.tsx');
const checks=[
 ['Personal safety router is mounted',index.includes('apiRouter.use("/personal-safety", personalSafetyRoutes)')],
 ['Preferences read and update endpoints exist',route.includes('router.get("/preferences"')&&route.includes('router.patch("/preferences"')],
 ['Panic creates durable incident',route.includes('router.post("/panic"')&&route.includes('PersonalSafetyIncident.create')],
 ['Panic recipients are permission-scoped',route.includes('permissions:{$in:["emergency_assistance","receive_safety_alerts"]}')&&route.includes('role:"guardian",status:"active"')],
 ['Guardian on-behalf endpoint exists',route.includes('router.post("/incidents/on-behalf"')],
 ['On-behalf requires emergency_assistance',route.includes('permissions:"emergency_assistance"')],
 ['Incident is attributed to reporter and subject',model.includes('subjectUserId')&&model.includes('reporterUserId')&&route.includes('relationshipId:String(relationship._id)')],
 ['Incident idempotency is enforced',model.includes('idempotencyKey: { type: String, required: true, unique: true')],
 ['Family invitation supports emergency permission',family.includes('"emergency_assistance"')],
 ['Preferences UI calls backend',prefs.includes('/api/personal-safety/preferences')],
 ['Emergency UI calls canonical endpoints',emergency.includes('/api/personal-safety/panic')&&emergency.includes('/api/personal-safety/incidents/on-behalf')],
];
for(const [name,ok] of checks){console.log(`${ok?'PASS':'FAIL'} ${name}`);}
assert.equal(checks.filter(x=>x[1]).length,checks.length,`${checks.filter(x=>!x[1]).map(x=>x[0]).join('; ')}`);
console.log(`\n${checks.length}/${checks.length} static contract checks passed.`);
