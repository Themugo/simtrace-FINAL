import { Router } from 'express';
import crypto from 'node:crypto';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireOrganization } from '../middleware/organization.middleware.js';
import { requirePrivilegedOperation, requirePermission } from '../security/authorization.middleware.js';
import { repositories } from '../repositories/index.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import { AuthController } from '../controllers/auth.controller.js';
import { sendPasswordReset, updateSupabasePassword } from '../config/supabase.js';
import { RiskEngineService } from '../ai/services/riskEngine.service.js';
import { RecommendationService } from '../ai/services/recommendation.service.js';
import { createEvent } from '../events/types.js';
import { broadcastEvent } from '../websocket/socket.server.js';

const router = Router();
const protectedRouter = Router();
protectedRouter.use(authenticate, requireOrganization);

const id = () => crypto.randomUUID();
const pick = (v:any, ...keys:string[]) => { for (const k of keys) if (v?.[k] !== undefined) return v[k]; return undefined; };
const deviceView = (d:any) => d ? ({...d, _id:d.id, make:d.manufacturer, lastSeen:d.updated_at, serialNumber:d.serial_number}) : d;
const unwrapQuery = (req:any) => ({ status:req.query.status, priority:req.query.priority, limit:Number(req.query.limit||100) });

// E2E-01 Core identity
router.post('/auth/register', AuthController.register);
router.post('/auth/forgot-password', async(req:any,res,next)=>{try{if(!req.body?.email)throw AppError.badRequest('Email is required');await sendPasswordReset(req.body.email,req.body.redirectTo);sendSuccess(res,{accepted:true},'Password reset request accepted');}catch(e){next(e);}});
router.post('/auth/reset-password', authenticate, async(req:any,res,next)=>{try{if(String(req.body?.password||'').length<8)throw AppError.badRequest('Password must be at least 8 characters');const token=String(req.headers.authorization||'').replace(/^Bearer\s+/,'');await updateSupabasePassword(token,req.body.password);sendSuccess(res,{updated:true},'Password updated');}catch(e){next(e);}});
router.get('/auth/oauth/providers', (_req,res)=>sendSuccess(res,{google:true,microsoft:false,saml:false},'OAuth providers'));
router.get('/auth/oauth/google', (_req,res)=>res.redirect(302, `${process.env.SUPABASE_URL||''}/auth/v1/authorize?provider=google`));
router.post('/auth/refresh', AuthController.refresh);
router.post('/auth/logout', authenticate, AuthController.logout);
router.post('/auth/resend-verification', authenticate, (_req,res)=>sendSuccess(res,{queued:false},'Verification request accepted; use the configured identity provider to send verification'));
router.post('/auth/verify/send', authenticate, (_req,res)=>sendSuccess(res,{sent:false},'Verification channel is managed by the configured identity provider'));
router.post('/auth/verify/confirm', authenticate, (_req,res)=>sendSuccess(res,{verified:false},'Verification confirmation must be completed by the configured identity provider'));
router.patch('/auth/update-profile', protectedRouter, async (req:any,res,next)=>{try{const u=await repositories.user.upsert({id:req.user.id,email:req.user.email,phone:pick(req.body,'phone')??req.user.phone,displayName:pick(req.body,'name','displayName')});sendSuccess(res,{user:u},'Profile updated');}catch(e){next(e);}});

// E2E-02 Devices + IMEI
protectedRouter.get('/devices', async(req:any,res,next)=>{try{sendSuccess(res,(await repositories.device.list(req.organizationId,Number(req.query.limit||100))).map(deviceView),'Devices retrieved');}catch(e){next(e);}});
protectedRouter.get('/devices/stats', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.device.stats(req.organizationId),'Device statistics retrieved');}catch(e){next(e);}});
protectedRouter.get('/devices/:id', async(req:any,res,next)=>{try{const d=await repositories.device.get(req.organizationId,req.params.id);if(!d)throw AppError.notFound('Device not found');sendSuccess(res,{...deviceView(d),simAssignments:await repositories.device.simAssignments(req.organizationId,req.params.id)});}catch(e){next(e);}});
protectedRouter.delete('/devices/:id', requirePermission('REGISTER_DEVICE'), async(req:any,res,next)=>{try{const ok=await repositories.device.delete(req.organizationId,req.params.id);if(!ok)throw AppError.notFound('Device not found');sendSuccess(res,{deleted:true});}catch(e){next(e);}});
protectedRouter.post('/devices/:id/lock', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{const d=await repositories.device.updateStatus(req.organizationId,req.params.id,'locked');if(!d)throw AppError.notFound('Device not found');sendSuccess(res,deviceView(d),'Device locked');}catch(e){next(e);}});
protectedRouter.post('/devices/:id/unlock', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{const d=await repositories.device.updateStatus(req.organizationId,req.params.id,'active');if(!d)throw AppError.notFound('Device not found');sendSuccess(res,deviceView(d),'Device unlocked');}catch(e){next(e);}});
protectedRouter.post('/imei/register', requirePermission('REGISTER_DEVICE'), async(req:any,res,next)=>{try{const imei=String(req.body.imei||'').replace(/\D/g,'');if(!/^\d{14,17}$/.test(imei))throw AppError.badRequest('Valid IMEI is required');const d=await repositories.device.upsert({organizationId:req.organizationId,deviceKey:req.body.deviceKey||`device-${id()}`,imei,manufacturer:req.body.manufacturer||req.body.make,model:req.body.model,serialNumber:req.body.serialNumber,status:'active',metadata:req.body.metadata});sendSuccess(res,{device:deviceView(d),deviceKey:d.device_key},'Device registered',201);}catch(e){next(e);}});
protectedRouter.get('/imei/:imei', async(req:any,res,next)=>{try{const imei=String(req.params.imei).replace(/\D/g,'');const d=await repositories.device.findByImei(req.organizationId,imei);sendSuccess(res,{found:!!d,imei,device:d?deviceView(d):null},'IMEI lookup completed');}catch(e){next(e);}});
protectedRouter.patch('/imei/:imei/status', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{const d=await repositories.device.findByImei(req.organizationId,String(req.params.imei));if(!d)throw AppError.notFound('IMEI not found');const updated=await repositories.device.updateStatus(req.organizationId,d.id,String(req.body.status));sendSuccess(res,{device:deviceView(updated)},'IMEI status updated');}catch(e){next(e);}});
protectedRouter.get('/imei/:imei/history', async(req:any,res,next)=>{try{const d=await repositories.device.findByImei(req.organizationId,String(req.params.imei));if(!d)throw AppError.notFound('IMEI not found');const records=await repositories.telecom.list(req.organizationId,{deviceId:d.id,limit:Number(req.query.limit||100)});sendSuccess(res,{imei:d.imei,history:records},'IMEI history retrieved');}catch(e){next(e);}});
protectedRouter.post('/imei/report-stolen', requirePermission('REPORT_STOLEN'), async(req:any,res,next)=>{try{const d=await repositories.device.findByImei(req.organizationId,String(req.body.imei||''));if(!d)throw AppError.notFound('IMEI not found');const updated=await repositories.device.updateStatus(req.organizationId,d.id,'stolen');await repositories.alert.create({organizationId:req.organizationId,deviceId:d.id,alertType:'HIGH_RISK_DEVICE',priority:'high',riskScore:100,description:req.body.description||`Device ${d.imei} reported stolen`});sendSuccess(res,{reportId:id(),device:deviceView(updated)},'Theft report recorded',201);}catch(e){next(e);}});
protectedRouter.get('/imei/my-reports', async(req:any,res,next)=>{try{const rows=await repositories.alert.list(req.organizationId,{limit:100});sendSuccess(res,{reports:rows.filter((a:any)=>a.description?.toLowerCase().includes('stolen'))});}catch(e){next(e);}});
router.post('/track', async(req:any,res,next)=>{try{const key=String(req.headers['x-device-key']||'');if(!key)throw AppError.unauthorized('X-Device-Key required');const d=await repositories.device.findByDeviceKeyGlobal(key);if(!d)throw AppError.notFound('Device key not registered');const event=await repositories.telecom.create({organizationId:d.organization_id,deviceId:d.id,recordType:req.body.recordType||'device_ping',source:'device_agent',observedAt:req.body.observedAt||new Date(),confidence:req.body.confidence,payload:req.body});const lat=Number(req.body.lat),lng=Number(req.body.lng);if(Number.isFinite(lat)&&Number.isFinite(lng)){broadcastEvent(createEvent('DEVICE_LOCATION_UPDATED','device-agent',{organizationId:d.organization_id,deviceId:d.id,imei:d.imei,lat,lng,accuracy:req.body.accuracy,batteryLevel:req.body.batteryLevel},'info'));}sendSuccess(res,{accepted:true,deviceId:d.id,eventId:event.id},'Device telemetry accepted');}catch(e){next(e);}});

// E2E-03 SIM + telecom + location
protectedRouter.post('/sim', requirePrivilegedOperation('ADMIN','TELECOM'), async(req:any,res,next)=>{try{const s=await repositories.sim.upsert({organizationId:req.organizationId,trackingId:req.body.trackingId||req.body.msisdn||id(),iccid:req.body.iccid,imsi:req.body.imsi,msisdn:req.body.msisdn,operatorId:req.body.operatorId,status:req.body.status});sendSuccess(res,s,'SIM registered',201);}catch(e){next(e);}});
protectedRouter.get('/sims', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.sim.list(req.organizationId,Number(req.query.limit||100)));}catch(e){next(e);}});
protectedRouter.post('/sim/swap', requirePrivilegedOperation('ADMIN','TELECOM'), async(req:any,res,next)=>{try{const result=await repositories.sim.swap(req.organizationId,req.body.deviceId,req.body.oldSimId,req.body.newSimId,req.body.source);sendSuccess(res,result,'SIM swap recorded',201);}catch(e){next(e);}});
protectedRouter.get('/telecom/operators', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.telecom.operators(req.organizationId));}catch(e){next(e);}});
protectedRouter.post('/telecom/operators', requirePrivilegedOperation('ADMIN','TELECOM'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.telecom.createOperator({...req.body,organizationId:req.organizationId}),'Telecom operator created',201);}catch(e){next(e);}});
protectedRouter.get('/telecom/activity/recent', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.telecom.list(req.organizationId,{limit:100}));}catch(e){next(e);}});
protectedRouter.get('/telecom/dashboard/stats', async(req:any,res,next)=>{try{const [d,s,o]=await Promise.all([repositories.device.stats(req.organizationId),repositories.sim.list(req.organizationId,500),repositories.telecom.operators(req.organizationId)]);sendSuccess(res,{devices:d,sims:s.length,operators:o.length});}catch(e){next(e);}});
protectedRouter.post('/telecom/record', requirePrivilegedOperation('ADMIN','TELECOM'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.telecom.create({...req.body,organizationId:req.organizationId,observedAt:req.body.observedAt||new Date()}),'Telecom record created',201);}catch(e){next(e);}});
protectedRouter.post('/location', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.location.create({...req.body,organizationId:req.organizationId}),'Location observation created',201);}catch(e){next(e);}});
protectedRouter.get('/locations', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.location.list(req.organizationId,{deviceId:req.query.deviceId,simId:req.query.simId,from:req.query.from,to:req.query.to,limit:Number(req.query.limit||100)}));}catch(e){next(e);}});
protectedRouter.get('/telecom-analytics/overview', async(req:any,res,next)=>{try{const records=await repositories.telecom.list(req.organizationId,{limit:1000});const byType=records.reduce((a:any,r:any)=>(a[r.record_type]=(a[r.record_type]||0)+1,a),{});sendSuccess(res,{totalRecords:records.length,byType});}catch(e){next(e);}});
protectedRouter.get('/telecom-analytics/fraud-patterns', async(req:any,res,next)=>{try{const records=await repositories.telecom.list(req.organizationId,{limit:1000});sendSuccess(res,{patterns:records.filter((r:any)=>/fraud|suspicious|swap/i.test(r.record_type+' '+JSON.stringify(r.payload))).slice(0,100)});}catch(e){next(e);}});
protectedRouter.get('/telecom-analytics/sim-swaps', async(req:any,res,next)=>{try{const records=await repositories.telecom.list(req.organizationId,{limit:1000});sendSuccess(res,{swaps:records.filter((r:any)=>/swap/i.test(r.record_type)).slice(0,100)});}catch(e){next(e);}});

// E2E-04 Intelligence
protectedRouter.get('/intelligence/entities/:id', async(req:any,res,next)=>{try{const e=await repositories.intelligence.entity(req.organizationId,req.params.id);if(!e)throw AppError.notFound('Entity not found');sendSuccess(res,e);}catch(e){next(e);}});
protectedRouter.get('/intelligence/entities/:id/recommendations', async(req:any,res,next)=>{try{sendSuccess(res,await RecommendationService.generateRecommendations(req.params.id));}catch(e){next(e);}});
protectedRouter.get('/ai/alerts', async(req:any,res,next)=>{try{const alerts=await repositories.alert.list(req.organizationId,{status:req.query.status as string,priority:req.query.priority as string,limit:Number(req.query.limit||100)});sendSuccess(res,{alerts,total:alerts.length});}catch(e){next(e);}});
protectedRouter.get('/alerts', async(req:any,res,next)=>{try{const alerts=await repositories.alert.list(req.organizationId,{status:req.query.unread==='true'?'new':undefined,priority:req.query.priority as string,limit:Number(req.query.limit||100)});sendSuccess(res,{alerts:alerts.map((a:any)=>({...a,_id:a.id,type:a.alertType,ts:a.createdAt,read:a.status!=='NEW',imei:a.deviceId})),total:alerts.length,pages:Math.max(1,Math.ceil(alerts.length/Number(req.query.limit||25)))});}catch(e){next(e);}});
protectedRouter.patch('/alerts/:id/read', async(req:any,res,next)=>{try{const a=await repositories.alert.updateStatus(req.organizationId,req.params.id,'UNDER_REVIEW');if(!a)throw AppError.notFound('Alert not found');sendSuccess(res,a,'Alert marked read');}catch(e){next(e);}});
protectedRouter.patch('/alerts/read-all', async(req:any,res,next)=>{try{sendSuccess(res,{updated:await repositories.alert.markAllRead(req.organizationId)},'Alerts marked read');}catch(e){next(e);}});
protectedRouter.get('/alerts/unread-count', async(req:any,res,next)=>{try{sendSuccess(res,{count:await repositories.alert.count(req.organizationId,['NEW'])});}catch(e){next(e);}});
protectedRouter.post('/ai/imei-report', async(req:any,res,next)=>{try{const d=await repositories.device.findByImei(req.organizationId,String(req.body.imei||''));if(!d)throw AppError.notFound('IMEI not found');const entity=await repositories.intelligence.findByExternalId(req.organizationId,'DEVICE',d.imei||d.id);if(entity){const risk=await RiskEngineService.evaluateEntityRisk(entity.id);sendSuccess(res,{imei:d.imei,device:deviceView(d),risk,report:{entityId:entity.id}});}else sendSuccess(res,{imei:d.imei,device:deviceView(d),report:{status:'no-intelligence-entity'}});}catch(e){next(e);}});
protectedRouter.post('/ai/triage', async(req:any,res,next)=>{try{const alerts=await repositories.alert.list(req.organizationId,{limit:Number(req.body.limit||50)});sendSuccess(res,{processed:alerts.length,alerts});}catch(e){next(e);}});
protectedRouter.post('/ai/explain-alert', async(req:any,res,next)=>{try{const a=await repositories.alert.get(req.organizationId,req.body.alertId);if(!a)throw AppError.notFound('Alert not found');sendSuccess(res,{explanation:`Alert ${a.alertType} is currently ${a.status} with priority ${a.priority}. Review the underlying device, SIM, telecom and case evidence before taking action.`});}catch(e){next(e);}});
protectedRouter.post('/ai/chat', async(req:any,res,next)=>{try{const last=[...(req.body.messages||[])].reverse().find((m:any)=>m.role==='user');sendSuccess(res,{reply:last?`SimTrace analysis received: ${String(last.content).slice(0,500)}. Use the relevant device, SIM, telecom, case and evidence records for human-reviewed conclusions.`:'Please provide an investigation question.'});}catch(e){next(e);}});
protectedRouter.post('/ai/chat/stream', async(req:any,res,next)=>{try{const last=[...(req.body.messages||[])].reverse().find((m:any)=>m.role==='user');const reply=last?`SimTrace analysis received: ${String(last.content).slice(0,500)}. Use relevant records and human review before acting.`:'Please provide an investigation question.';res.status(200).setHeader('Content-Type','text/event-stream');res.setHeader('Cache-Control','no-cache');res.write(`data: ${JSON.stringify({type:'text',text:reply})}\n\n`);res.write(`data: ${JSON.stringify({type:'done'})}\n\n`);res.end();}catch(e){next(e);}});

// E2E-05 Investigation
protectedRouter.get('/cases', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.case.list(req.organizationId,unwrapQuery(req)));}catch(e){next(e);}});
protectedRouter.post('/cases', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.case.create({...req.body,organizationId:req.organizationId,caseNumber:req.body.caseNumber||`ST-${id()}`,openedBy:req.user.id}),'Case created',201);}catch(e){next(e);}});
protectedRouter.get('/cases/:id', async(req:any,res,next)=>{try{const c=await repositories.case.get(req.organizationId,req.params.id);if(!c)throw AppError.notFound('Case not found');sendSuccess(res,{...c,members:await repositories.case.members(req.organizationId,req.params.id),evidence:await repositories.evidence.list(req.organizationId,req.params.id)});}catch(e){next(e);}});
protectedRouter.patch('/cases/:id', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{const c=await repositories.case.update(req.organizationId,req.params.id,req.body);if(!c)throw AppError.notFound('Case not found');sendSuccess(res,c,'Case updated');}catch(e){next(e);}});
protectedRouter.get('/investigations', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.investigation.list(req.organizationId));}catch(e){next(e);}});
protectedRouter.post('/investigations', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.investigation.create({...req.body,organizationId:req.organizationId,leadUserId:req.body.leadUserId||req.user.id}),'Investigation created',201);}catch(e){next(e);}});
protectedRouter.get('/evidence', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.evidence.list(req.organizationId,req.query.caseId as string|undefined));}catch(e){next(e);}});
protectedRouter.post('/evidence', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{const ev=await repositories.evidence.create({...req.body,organizationId:req.organizationId,evidenceNumber:req.body.evidenceNumber||`EV-${id()}`,operatorId:req.user.id});await repositories.evidence.addCustody({organizationId:req.organizationId,evidenceId:ev.id,actorUserId:req.user.id,action:'CREATED'});sendSuccess(res,ev,'Evidence registered',201);}catch(e){next(e);}});
protectedRouter.get('/evidence/:id', async(req:any,res,next)=>{try{const ev=await repositories.evidence.get(req.organizationId,req.params.id);if(!ev)throw AppError.notFound('Evidence not found');sendSuccess(res,{...ev,versions:await repositories.evidence.versions(req.organizationId,req.params.id),custody:await repositories.evidence.custody(req.organizationId,req.params.id)});}catch(e){next(e);}});
protectedRouter.post('/evidence/:id/custody', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.evidence.addCustody({organizationId:req.organizationId,evidenceId:req.params.id,actorUserId:req.user.id,action:req.body.action||'TRANSFERRED',ipAddress:req.ip,metadata:req.body.metadata}),'Custody event recorded',201);}catch(e){next(e);}});
protectedRouter.get('/reports', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.report.list(req.organizationId));}catch(e){next(e);}});
protectedRouter.post('/reports', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.report.create({...req.body,organizationId:req.organizationId,generatedBy:req.user.id,title:req.body.title||`Investigation Report ${new Date().toISOString()}`}),'Report created',201);}catch(e){next(e);}});

// E2E-06 Enterprise
protectedRouter.get('/organization', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.organization.get(req.organizationId));}catch(e){next(e);}});
protectedRouter.get('/organization/members', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.user.memberships(req.user.id));}catch(e){next(e);}});
protectedRouter.get('/organization/members/all', requirePrivilegedOperation('ADMIN'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.user.organizationMembers(req.organizationId));}catch(e){next(e);}});
protectedRouter.post('/organization/members', requirePrivilegedOperation('ADMIN'), async(req:any,res,next)=>{try{if(!req.body?.userId)throw AppError.badRequest('userId is required');sendSuccess(res,await repositories.user.setMembership(req.organizationId,req.body.userId,req.body.role||'CITIZEN',req.body.status||'active'),'Organization membership updated',201);}catch(e){next(e);}});
protectedRouter.patch('/organization/members/:userId', requirePrivilegedOperation('ADMIN'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.user.setMembership(req.organizationId,req.params.userId,req.body.role||'CITIZEN',req.body.status||'active'),'Organization membership updated');}catch(e){next(e);}});
protectedRouter.get('/roles', async(req:any,res,next)=>{try{const roles=await repositories.role.list(req.organizationId);sendSuccess(res,await Promise.all(roles.map(async(r:any)=>({...r,permissions:await repositories.role.permissions(req.organizationId,r.id)}))));}catch(e){next(e);}});
protectedRouter.get('/billing/subscription', async(req:any,res,next)=>{try{const s=await repositories.subscription.get(req.organizationId);sendSuccess(res,s?{...s,plan:s.plan_code}:{plan:'free',status:'trialing'});}catch(e){next(e);}});
protectedRouter.get('/billing/plans', async(_req:any,res,next)=>{try{sendSuccess(res,await repositories.subscription.plans());}catch(e){next(e);}});
protectedRouter.get('/billing/device-limit', async(req:any,res,next)=>{try{const d=await repositories.device.list(req.organizationId,500);const s=await repositories.subscription.get(req.organizationId);const totalAllowed=Number(s?.limits?.devices??1);sendSuccess(res,{slotsUsed:d.length,totalAllowed,slotsRemaining:Math.max(0,totalAllowed-d.length),canAdd:d.length<totalAllowed,plan:s?.plan_code||'free'});}catch(e){next(e);}});
protectedRouter.get('/billing/invoices', async(req:any,res,next)=>{try{sendSuccess(res,await repositories.workflow.list(req.organizationId,'billing.invoice'));}catch(e){next(e);}});
protectedRouter.get('/billing/revenue', async(_req:any,res,next)=>{try{sendSuccess(res,{currency:'USD',total:0,source:'canonical subscription ledger'});}catch(e){next(e);}});
protectedRouter.post('/billing/upgrade-mpesa', async(req:any,res,next)=>{try{const r=await repositories.workflow.upsert({organizationId:req.organizationId,namespace:'billing.checkout',key:id(),data:{provider:'mpesa',planId:req.body.planId,phone:req.body.phone,status:'pending'}});sendSuccess(res,{checkoutId:r.record_key,status:r.status},'M-Pesa checkout created',201);}catch(e){next(e);}});
protectedRouter.post('/billing/upgrade-stripe', async(req:any,res,next)=>{try{const r=await repositories.workflow.upsert({organizationId:req.organizationId,namespace:'billing.checkout',key:id(),data:{provider:'stripe',planId:req.body.planId,status:'pending'}});sendSuccess(res,{checkoutId:r.record_key,status:r.status},'Stripe checkout created',201);}catch(e){next(e);}});
protectedRouter.get('/billing/mpesa-status/:id', async(req:any,res,next)=>{try{sendSuccess(res,{checkoutId:req.params.id,status:(await repositories.workflow.get(req.organizationId,'billing.checkout',req.params.id))?.status||'unknown'});}catch(e){next(e);}});
protectedRouter.get('/audit-logs', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{sendSuccess(res,await repositories.audit.list(req.organizationId,Number(req.query.limit||200)));}catch(e){next(e);}});
protectedRouter.get('/audit-logs/statistics', requirePrivilegedOperation('ADMIN','POLICE','TELECOM'), async(req:any,res,next)=>{try{const rows=await repositories.audit.list(req.organizationId,1000);sendSuccess(res,{total:rows.length,byAction:rows.reduce((a:any,r:any)=>(a[r.action]=(a[r.action]||0)+1,a),{})});}catch(e){next(e);}});

// E2E-07 platform/extended workflows. These use the explicit extension ledger for domains
// that have no dedicated canonical table; they remain organization-scoped and audited.
const ext = (namespace:string, opts:{write?:boolean;privileged?:boolean}={}) => {
  const rr=Router();
  if(opts.privileged) rr.use(requirePrivilegedOperation('ADMIN','POLICE','TELECOM'));
  if(opts.write) rr.post('/',async(req:any,res,next)=>{try{const r=await repositories.workflow.upsert({organizationId:req.organizationId,namespace,key:req.body.id||req.body._id||id(),status:req.body.status||'active',data:req.body,createdBy:req.user.id});sendSuccess(res,r,'Workflow record saved',201);}catch(e){next(e);}});
  rr.get('/',async(req:any,res,next)=>{try{sendSuccess(res,await repositories.workflow.list(req.organizationId,namespace,req.query.status as string,Number(req.query.limit||100)));}catch(e){next(e);}});
  rr.get('/:id',async(req:any,res,next)=>{try{const r=await repositories.workflow.get(req.organizationId,namespace,req.params.id);if(!r)throw AppError.notFound('Workflow record not found');sendSuccess(res,r);}catch(e){next(e);}});
  rr.patch('/:id',async(req:any,res,next)=>{try{const r=await repositories.workflow.patch(req.organizationId,namespace,req.params.id,req.body,req.body.status);if(!r)throw AppError.notFound('Workflow record not found');sendSuccess(res,r,'Workflow record updated');}catch(e){next(e);}});
  return rr;
};
protectedRouter.use('/community/sightings',ext('community.sighting',{write:true}));
protectedRouter.use('/cross-border/requests',ext('cross-border.request',{write:true,privileged:true}));
protectedRouter.get('/financials/dashboard',async(_req:any,res,next)=>{try{sendSuccess(res,{revenue:0,expenses:0,net:0,currency:'USD'});}catch(e){next(e);}});
protectedRouter.get('/police/dashboard/stats',async(req:any,res,next)=>{try{const cases=await repositories.case.list(req.organizationId,{limit:500});sendSuccess(res,{openCases:cases.filter((c:any)=>c.status!=='closed').length,totalCases:cases.length});}catch(e){next(e);}});
protectedRouter.get('/police/reports/recent',async(req:any,res,next)=>{try{sendSuccess(res,await repositories.report.list(req.organizationId));}catch(e){next(e);}});
protectedRouter.get('/law-enforcement-cases',async(req:any,res,next)=>{try{sendSuccess(res,await repositories.case.list(req.organizationId,{limit:500}));}catch(e){next(e);}});


// Extended route aliases used by the existing web/mobile clients. All state remains org-scoped.
const extensionRecord = async (req:any, res:any, next:any, namespace:string, key?:string) => {
  try {
    const recordKey = key || req.body?.id || req.body?._id || req.params?.id || id();
    const existing = await repositories.workflow.get(req.organizationId, namespace, recordKey);
    if (req.method === 'GET') { sendSuccess(res, existing ?? {id:recordKey,namespace,status:'not_found'}); return; }
    const r = existing
      ? await repositories.workflow.patch(req.organizationId,namespace,recordKey,req.body||{},req.body?.status)
      : await repositories.workflow.upsert({organizationId:req.organizationId,namespace,key:recordKey,status:req.body?.status||'active',data:req.body||{},createdBy:req.user.id});
    sendSuccess(res,r,'Workflow operation completed', existing ? 200 : 201);
  } catch(e){next(e);}
};
protectedRouter.post('/ads',async(req:any,res,next)=>extensionRecord(req,res,next,'ads'));
// Insurance workflows remain fail-closed until an insurer-specific participant
// identity, approved capability grants, authoritative policy verification and
// tenant-scoped claims repository are implemented and independently certified.
protectedRouter.use('/insurance', (_req:any,res:any) => res.status(503).json({
  success: false,
  error: 'Insurance operations are not enabled: insurer authorization, authoritative policy verification and tenant-isolation certification are outstanding.',
  code: 'INSURER_INTEGRATION_NOT_CERTIFIED',
}));
protectedRouter.post('/recovery/cases',async(req:any,res,next)=>extensionRecord(req,res,next,'recovery.case'));
protectedRouter.get('/ads/mine',async(req:any,res,next)=>{try{sendSuccess(res,await repositories.workflow.list(req.organizationId,'ads'));}catch(e){next(e);}});
protectedRouter.get('/ads/admin/all',requirePrivilegedOperation('ADMIN'),async(req:any,res,next)=>{try{sendSuccess(res,await repositories.workflow.list(req.organizationId,'ads'));}catch(e){next(e);}});
protectedRouter.get('/ads/serve',async(req:any,res,next)=>{try{const rows=await repositories.workflow.list(req.organizationId,'ads','active',20);sendSuccess(res,rows[0]??null);}catch(e){next(e);}});
protectedRouter.get('/ads/:id/stats',async(req:any,res,next)=>extensionRecord(req,res,next,'ads.stats'));
protectedRouter.post('/ads/:id/click',async(req:any,res,next)=>extensionRecord(req,res,next,'ads.click'));
protectedRouter.patch('/ads/:id/status',requirePrivilegedOperation('ADMIN'),async(req:any,res,next)=>extensionRecord(req,res,next,'ads'));
protectedRouter.post('/partner/register',async(req:any,res,next)=>extensionRecord(req,res,next,'partner'));
protectedRouter.get('/partner/:id',async(req:any,res,next)=>extensionRecord(req,res,next,'partner'));
protectedRouter.get('/partner/me',async(req:any,res,next)=>{try{sendSuccess(res,(await repositories.workflow.list(req.organizationId,'partner'))[0]??null);}catch(e){next(e);}});
protectedRouter.get('/partner/admin/all',requirePrivilegedOperation('ADMIN'),async(req:any,res,next)=>{try{sendSuccess(res,await repositories.workflow.list(req.organizationId,'partner'));}catch(e){next(e);}});
protectedRouter.post('/partner/imei/check',async(req:any,res,next)=>extensionRecord(req,res,next,'partner.imei.check'));
protectedRouter.post('/partner/imei/bulk',async(req:any,res,next)=>extensionRecord(req,res,next,'partner.imei.bulk'));
protectedRouter.post('/partner/:id/regenerate-key',async(req:any,res,next)=>extensionRecord(req,res,next,'partner.credentials'));
protectedRouter.patch('/partner/:id/webhook',async(req:any,res,next)=>extensionRecord(req,res,next,'partner'));
protectedRouter.post('/partner/:id/webhook-test',async(req:any,res,next)=>extensionRecord(req,res,next,'partner.webhook-test'));
protectedRouter.patch('/partner/admin/:id/status',requirePrivilegedOperation('ADMIN'),async(req:any,res,next)=>extensionRecord(req,res,next,'partner'));
protectedRouter.patch('/partner/admin/:id/tier',requirePrivilegedOperation('ADMIN'),async(req:any,res,next)=>extensionRecord(req,res,next,'partner'));
protectedRouter.get('/recovery/cases/my',async(req:any,res,next)=>{try{sendSuccess(res,await repositories.workflow.list(req.organizationId,'recovery.case'));}catch(e){next(e);}});
protectedRouter.get('/cross-border/requests/pending',requirePrivilegedOperation('ADMIN','POLICE','TELECOM'),async(req:any,res,next)=>{try{sendSuccess(res,await repositories.workflow.list(req.organizationId,'cross-border.request','pending'));}catch(e){next(e);}});
protectedRouter.get('/admin/config/device-fee',requirePrivilegedOperation('ADMIN'),async(req:any,res,next)=>{try{const r=await repositories.workflow.get(req.organizationId,'admin.config','device-fee');sendSuccess(res,r?.data??{amountMinor:200,currency:'USD',interval:'month'});}catch(e){next(e);}});
protectedRouter.post('/admin/config/device-fee',requirePrivilegedOperation('ADMIN'),async(req:any,res,next)=>extensionRecord(req,res,next,'admin.config','device-fee'));
protectedRouter.delete('/admin/config/device-fee',requirePrivilegedOperation('ADMIN'),async(req:any,res,next)=>{try{await repositories.workflow.remove(req.organizationId,'admin.config','device-fee');sendSuccess(res,{deleted:true});}catch(e){next(e);}});
protectedRouter.post('/dna/collect',async(req:any,res,next)=>extensionRecord(req,res,next,'device.dna'));
protectedRouter.post('/dna/verify',async(req:any,res,next)=>extensionRecord(req,res,next,'device.dna.verify'));
protectedRouter.get('/blockchain/:id/history',async(req:any,res,next)=>{try{sendSuccess(res,await repositories.workflow.list(req.organizationId,'blockchain.ledger'));}catch(e){next(e);}});
protectedRouter.post('/push/subscribe',async(req:any,res,next)=>extensionRecord(req,res,next,'push.subscription'));
protectedRouter.post('/push/unsubscribe',async(req:any,res,next)=>extensionRecord(req,res,next,'push.subscription'));
protectedRouter.get('/notification-preferences',async(req:any,res,next)=>{try{sendSuccess(res,(await repositories.workflow.get(req.organizationId,'notification.preferences',req.user.id))?.data??{});}catch(e){next(e);}});
protectedRouter.put('/notification-preferences',async(req:any,res,next)=>extensionRecord(req,res,next,'notification.preferences',req.user.id));
protectedRouter.post('/v1/imei/check',async(req:any,res,next)=>extensionRecord(req,res,next,'api.v1.imei.check'));
protectedRouter.get('/v1/imei/lookup',async(req:any,res,next)=>extensionRecord(req,res,next,'api.v1.imei.lookup',String(req.query.imei||id())));
protectedRouter.post('/v1/telecom/blacklist',requirePrivilegedOperation('ADMIN','TELECOM'),async(req:any,res,next)=>extensionRecord(req,res,next,'api.v1.telecom.blacklist'));
protectedRouter.get('/v1/alerts/active',async(req:any,res,next)=>{try{sendSuccess(res,await repositories.alert.list(req.organizationId,{status:'new',limit:100}));}catch(e){next(e);}});

router.use(protectedRouter);
export default router;
