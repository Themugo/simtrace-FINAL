import { Router, RequestHandler, Response, NextFunction } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { authenticate, AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { Device } from "../models/device.model.js";
import { User } from "../../db/index.js";
import { LocationConsent, TrackingSession, LocationRecord, LocationAccessAudit } from "../models/location.model.js";
import { DeviceDispute } from "../models/deviceDispute.model.js";
import { assertDevicePermission } from "../services/deviceAuthorization.service.js";
import { LostDeviceReport } from "../models/lostDeviceReport.model.js";
import { AppError } from "../utils/AppError.js";
import { encryptCoordinates, decryptCoordinates } from "../services/locationEncryption.service.js";
import { getLocationProviderStatus } from "../services/locationProvider.service.js";
import { FamilyConsent, FamilyMembership } from "../models/familySafety.model.js";

const router = Router();
router.use(authenticate, requirePersistedAccount);
type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
const route = (fn: Handler): RequestHandler => (req,res,next) => { void fn(req as AuthenticatedRequest,res,next).catch(next); };
const actorId = (req: AuthenticatedRequest) => {
  if (!req.user?.id || !Types.ObjectId.isValid(req.user.id)) throw AppError.unauthorized();
  return new Types.ObjectId(req.user.id);
};

type LocationRecordSnapshot = {
  _id: Types.ObjectId;
  capturedAt: Date;
  coordinatesCiphertext: string;
  coordinatesIv: string;
  coordinatesTag: string;
  accuracyM: number;
  source: string;
  receivedAt: Date;
  quality: string;
  integrityStatus: string;
};
async function audit(req: AuthenticatedRequest, action: string, deviceId: Types.ObjectId, resourceId?: string, purpose?: string, outcome="success") {
  await LocationAccessAudit.create({ actorId: actorId(req), deviceId, action, resourceId, purpose, outcome, ipAddress: req.ip, userAgent: req.get("user-agent")?.slice(0,250) });
}
async function ownedDevice(deviceId: string, ownerId: Types.ObjectId) {
  if (!Types.ObjectId.isValid(deviceId)) throw AppError.notFound("Device not found");
  const d = await Device.findOne({ _id: deviceId, owner: ownerId, ownershipVerificationStatus: "verified" });
  if (!d) throw AppError.notFound("Device not found");
  await assertDevicePermission(d, ownerId, "view");
  if (d.securityHold || await DeviceDispute.exists({ deviceId: d._id, active: true })) throw new AppError("Location access is suspended while this device is under security review.",423,"DEVICE_SECURITY_HOLD");
  if (["removed","revoked","transferred","suspended","blacklisted","ownership_transfer_pending"].includes(d.status)) throw AppError.forbidden("This device is not eligible for location collection.");
  return d;
}
const consentInput = z.object({
  deviceId:z.string().regex(/^[a-f\d]{24}$/i), recipientId:z.string().regex(/^[a-f\d]{24}$/i),
  purpose:z.enum(["personal_safety","family_safety","lost_device_recovery","other"]),
  purposeDescription:z.string().trim().max(500).optional(),
  scopes:z.array(z.enum(["current","last_known","history","updates","background","share"])).min(1).max(6),
  expiresAt:z.string().datetime()
});
router.post("/consents", route(async(req,res)=>{
  const owner=actorId(req), input=consentInput.parse(req.body);
  const device=await ownedDevice(input.deviceId,owner);
  if(input.scopes.includes("background") && !input.scopes.includes("updates")) throw AppError.badRequest("Background scope must include location updates.");
  if(!await User.exists({_id:new Types.ObjectId(input.recipientId)})) throw AppError.badRequest("Recipient account does not exist.");
  if (input.purpose === "family_safety") {
    const familyConsent: any = await FamilyConsent.findOne({
      userId: owner.toString(), grantedToUserId: input.recipientId, status: "active", expiresAt: { $gt: new Date() }, permissions: "view_location",
    }).select("familyId").lean();
    if (!familyConsent) throw AppError.forbidden("An active family-level location consent is required before device-specific sharing.");
    const familyMembership = await FamilyMembership.findOne({
      familyId: familyConsent.familyId, userId: input.recipientId, status: "active", permissions: "view_location",
    }).select("_id").lean();
    if (!familyMembership) throw AppError.forbidden("The recipient does not have an active family location-sharing permission.");
  }
  const expiry=new Date(input.expiresAt);
  if (expiry<=new Date() || expiry.getTime()>Date.now()+90*24*60*60*1000) throw AppError.badRequest("Consent expiry must be in the future and no more than 90 days away.");
  if (input.recipientId===owner.toString() && input.purpose==="family_safety") throw AppError.badRequest("Family sharing requires a separately named recipient.");
  const consent=await LocationConsent.create({
    deviceId:device._id,ownerId:owner,recipientId:new Types.ObjectId(input.recipientId),
    purpose:input.purpose,purposeDescription:input.purposeDescription,scopes:input.scopes,
    backgroundRequested:input.scopes.includes("background"),status:"GRANTED",grantedAt:new Date(),expiresAt:expiry,
    history:[{state:"GRANTED",actorId:owner,reason:"Explicit authenticated owner grant"}]
  });
  await audit(req,"CONSENT_GRANTED",device._id,String(consent._id),input.purpose);
  res.status(201).json({consent:{id:String(consent._id),deviceId:String(device._id),recipientId:input.recipientId,purpose:consent.purpose,scopes:consent.scopes,status:consent.status,grantedAt:consent.grantedAt,expiresAt:consent.expiresAt}});
}));
router.get("/consents", route(async(req,res)=>{
  const id=actorId(req);
  const rows=await LocationConsent.find({$or:[{ownerId:id},{recipientId:id}]}).select("-history").sort({createdAt:-1}).limit(100).lean();
  for(const c of rows) if(c.status==="GRANTED" && c.expiresAt<=new Date()) await LocationConsent.updateOne({_id:c._id,status:"GRANTED"},{$set:{status:"EXPIRED"},$push:{history:{state:"EXPIRED",at:new Date(),reason:"Consent expiry"}}});
  const fresh=rows.map(c=>({...c,status:c.status==="GRANTED"&&c.expiresAt<=new Date()?"EXPIRED":c.status}));
  res.json({consents:fresh});
}));
router.post("/consents/:id/revoke", route(async(req,res)=>{
  const id=actorId(req);
  if(!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Consent not found");
  const c=await LocationConsent.findOne({_id:req.params.id,ownerId:id});
  if(!c) throw AppError.notFound("Consent not found");
  if(c.status!=="REVOKED"){
    c.status="REVOKED"; c.revokedAt=new Date(); c.revokedBy=id;
    c.history.push({state:"REVOKED",actorId:id,at:new Date(),reason:"Owner revoked consent"});
    await c.save();
    await TrackingSession.updateMany({consentId:c._id,status:{$in:["ACTIVE","PAUSED"]}},{$set:{status:"REVOKED",stoppedAt:new Date(),stopReason:"Consent revoked"}});
  }
  await audit(req,"CONSENT_REVOKED",c.deviceId,String(c._id),c.purpose);
  res.json({success:true,status:"REVOKED",deviceEnforcement:"Enforced on connected client; disconnected clients must apply revocation on reconnect."});
}));
const sessionInput=z.object({deviceId:z.string().regex(/^[a-f\d]{24}$/i),consentId:z.string().regex(/^[a-f\d]{24}$/i),expiresAt:z.string().datetime()});
router.post("/sessions", route(async(req,res)=>{
  const owner=actorId(req), input=sessionInput.parse(req.body), device=await ownedDevice(input.deviceId,owner);
  const c=await LocationConsent.findOne({_id:input.consentId,deviceId:device._id,ownerId:owner,status:"GRANTED",expiresAt:{$gt:new Date()}});
  if(!c) throw AppError.forbidden("An active, unexpired consent is required.");
  if(!c.scopes.includes("updates")) throw AppError.forbidden("Consent does not include location updates.");
  if(device.status==="lost" && (c.purpose!=="lost_device_recovery" || !await LostDeviceReport.exists({deviceId:device._id,verifiedOwnerId:owner,active:true}))) throw AppError.forbidden("A lost device requires an active owner recovery case and recovery-scoped consent.");
  const requestedExpiry=new Date(input.expiresAt);
  if(requestedExpiry<=new Date()) throw AppError.badRequest("Session expiry must be in the future.");
  const expiry=new Date(Math.min(requestedExpiry.getTime(),c.expiresAt.getTime(),Date.now()+24*60*60*1000));
  const key=String(req.get("Idempotency-Key")||"").trim();
  if(key.length<12||key.length>128) throw AppError.badRequest("A 12–128 character Idempotency-Key header is required.");
  await TrackingSession.updateMany({ownerId:owner,status:"ACTIVE",expiresAt:{$lte:new Date()}},{$set:{status:"EXPIRED",stoppedAt:new Date(),stopReason:"Session expiry"}});
  const existing=await TrackingSession.findOne({ownerId:owner,idempotencyKey:key});
  if(existing){
    if(String(existing.deviceId)!==String(device._id)||String(existing.consentId)!==String(c._id)) throw new AppError("Idempotency key was already used for a different device or consent.",409,"IDEMPOTENCY_KEY_CONFLICT");
    res.json({session:{id:String(existing._id),status:existing.status,expiresAt:existing.expiresAt,scopes:existing.scopes},replayed:true});return;
  }
  const active=await TrackingSession.findOne({deviceId:device._id,ownerId:owner,status:"ACTIVE",expiresAt:{$gt:new Date()}});
  if(active){
    if(String(active.consentId)===String(c._id)){res.json({session:{id:String(active._id),status:active.status,expiresAt:active.expiresAt,scopes:active.scopes},replayed:true});return;}
    throw new AppError("This device already has an active tracking session.",409,"TRACKING_SESSION_ALREADY_ACTIVE");
  }
  const session=await TrackingSession.create({deviceId:device._id,ownerId:owner,consentId:c._id,purpose:c.purpose,scopes:c.scopes,status:"ACTIVE",expiresAt:expiry,idempotencyKey:key});
  await audit(req,"TRACKING_SESSION_STARTED",device._id,String(session._id),c.purpose);
  res.status(201).json({session:{id:String(session._id),status:session.status,expiresAt:session.expiresAt,scopes:session.scopes}});
}));
router.get("/sessions/:id", route(async(req,res)=>{
  const owner=actorId(req);
  if(!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Session not found");
  const session=await TrackingSession.findOne({_id:req.params.id,ownerId:owner});
  if(!session) throw AppError.notFound("Session not found");
  const device=await Device.findOne({_id:session.deviceId,owner,ownershipVerificationStatus:"verified",securityHold:{$ne:true},status:{$nin:["removed","revoked","transferred","suspended","blacklisted","ownership_transfer_pending"]}});
  const disputed=await DeviceDispute.exists({deviceId:session.deviceId,active:true});
  const consent=device&&!disputed?await LocationConsent.findOne({_id:session.consentId,deviceId:device._id,ownerId:owner,status:"GRANTED",expiresAt:{$gt:new Date()}}):null;
  const recoveryCaseActive=session.purpose!=="lost_device_recovery" || !!(await LostDeviceReport.exists({deviceId:session.deviceId,verifiedOwnerId:owner,active:true}));
  const active=session.status==="ACTIVE" && session.expiresAt>new Date() && !!consent && recoveryCaseActive;
  if(!active && session.status==="ACTIVE"){
    session.status=session.expiresAt<=new Date()?"EXPIRED":device&&!disputed?"REVOKED":"PAUSED";
    session.stoppedAt=session.status==="PAUSED"?undefined:new Date();
    session.stopReason="Device, consent or recovery authorization is no longer active";await session.save();
  }
  await audit(req,"TRACKING_SESSION_STATUS_VIEWED",session.deviceId,String(session._id),session.purpose);
  res.json({session:{id:String(session._id),status:active?"ACTIVE":session.status,expiresAt:session.expiresAt,backgroundAllowed:!!consent?.scopes.includes("background")}});
}));
router.post("/sessions/:id/stop", route(async(req,res)=>{
  const owner=actorId(req);
  if(!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Session not found");
  const s=await TrackingSession.findOne({_id:req.params.id,ownerId:owner});
  if(!s) throw AppError.notFound("Session not found");
  s.status="STOPPED";s.stoppedAt=new Date();s.stopReason="Owner stopped session";await s.save();
  await audit(req,"TRACKING_SESSION_STOPPED",s.deviceId,String(s._id),s.purpose);
  res.json({success:true,status:s.status});
}));
const locationInput=z.object({
  sessionId:z.string().regex(/^[a-f\d]{24}$/i),latitude:z.number().min(-90).max(90),
  longitude:z.number().min(-180).max(180),accuracyM:z.number().min(0).max(100000),
  altitudeM:z.number().min(-1000).max(100000).optional(),heading:z.number().min(0).max(360).optional(),
  speedMps:z.number().min(0).max(1500).optional(),capturedAt:z.string().datetime(),
  source:z.enum(["os_location","unknown"]).default("unknown"),
  collectionMethod:z.enum(["foreground","background"]),idempotencyKey:z.string().min(12).max(128)
});
router.post("/locations", route(async(req,res)=>{
  const owner=actorId(req), input=locationInput.parse(req.body);
  const session=await TrackingSession.findOne({_id:input.sessionId,ownerId:owner,status:"ACTIVE",expiresAt:{$gt:new Date()}});
  if(!session) throw AppError.forbidden("No active authorized tracking session.");
  const device=await ownedDevice(String(session.deviceId),owner);
  if(session.purpose==="lost_device_recovery" && !await LostDeviceReport.exists({deviceId:device._id,verifiedOwnerId:owner,active:true})) throw AppError.forbidden("The recovery case is no longer active.");
  const consent=await LocationConsent.findOne({_id:session.consentId,deviceId:device._id,ownerId:owner,status:"GRANTED",expiresAt:{$gt:new Date()}});
  if(!consent || !consent.scopes.includes("updates") || (input.collectionMethod==="background"&&!consent.scopes.includes("background"))) throw AppError.forbidden("Consent does not authorize this location update.");
  const captured=new Date(input.capturedAt), now=new Date();
  if(captured.getTime()>now.getTime()+2*60*1000 || captured.getTime()<now.getTime()-24*60*60*1000) throw AppError.badRequest("Location timestamp is outside the accepted clock-skew window.");
  const duplicate=await LocationRecord.findOne({sessionId:session._id,idempotencyKey:input.idempotencyKey}).select("_id");
  if(duplicate){res.json({accepted:true,duplicate:true,locationId:String(duplicate._id)});return;}
  const age=now.getTime()-captured.getTime();
  const quality=input.source==="unknown"?"UNVERIFIED":age>5*60*1000?"STALE":input.accuracyM<=25?"HIGH_CONFIDENCE":input.accuracyM<=100?"MODERATE_CONFIDENCE":"LOW_CONFIDENCE";
  const prior=await LocationRecord.findOne({deviceId:device._id}).sort({capturedAt:-1}).select("+coordinatesCiphertext +coordinatesIv +coordinatesTag capturedAt");
  let integrityStatus="UNVERIFIED";
  if(prior){
    const dt=(captured.getTime()-new Date(prior.capturedAt).getTime())/1000;
    if(dt<=0) integrityStatus="SUSPICIOUS";
    else {
      const previous=decryptCoordinates(prior.coordinatesCiphertext,prior.coordinatesIv,prior.coordinatesTag);
      const rad=Math.PI/180, dlat=(input.latitude-previous.latitude)*rad, dlon=(input.longitude-previous.longitude)*rad;
      const a=Math.sin(dlat/2)**2+Math.cos(previous.latitude*rad)*Math.cos(input.latitude*rad)*Math.sin(dlon/2)**2;
      const metres=6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
      if(metres/dt>100) integrityStatus="SUSPICIOUS";
    }
  }
  const encrypted=encryptCoordinates(input.latitude,input.longitude,{altitudeM:input.altitudeM,heading:input.heading,speedMps:input.speedMps});
  const loc=await LocationRecord.create({deviceId:device._id,ownerId:owner,sessionId:session._id,consentId:consent._id,
    ...encrypted,accuracyM:input.accuracyM,
    capturedAt:captured,source:input.source,collectionMethod:input.collectionMethod,quality,integrityStatus,idempotencyKey:input.idempotencyKey});
  session.lastLocationAt=captured;await session.save();
  await Device.updateOne({ _id: device._id }, { $set: { lastSeen: now } });
  await audit(req,"LOCATION_COLLECTED",device._id,String(loc._id),session.purpose);
  res.status(201).json({accepted:true,locationId:String(loc._id),quality,integrityStatus,receivedAt:loc.receivedAt});
}));
async function locationAccess(deviceId: Types.ObjectId, userId: Types.ObjectId, scope:"current"|"last_known"|"history") {
  const device=await Device.findById(deviceId);
  if(!device || device.securityHold || device.status==="ownership_transfer_pending" || await DeviceDispute.exists({deviceId,active:true})) return { allowed:false, consentIds:[] as Types.ObjectId[] };
  if(device.owner?.toString()===userId.toString() && device.ownershipVerificationStatus==="verified") return { allowed:true, consentIds:null as Types.ObjectId[] | null };
  const consents=await LocationConsent.find({deviceId,recipientId:userId,status:"GRANTED",expiresAt:{$gt:new Date()},scopes:scope}).select("_id ownerId purpose").lean();
  const authorized: Types.ObjectId[] = [];
  for (const consent of consents) {
    if (consent.purpose !== "family_safety") {
      authorized.push(consent._id as Types.ObjectId);
      continue;
    }
    const familyConsents: any[] = await FamilyConsent.find({
      userId: String(consent.ownerId), grantedToUserId: userId.toString(), status: "active", expiresAt: { $gt: new Date() }, permissions: "view_location",
    }).select("familyId").lean();
    if (!familyConsents.length) continue;
    const familyIds = familyConsents.map((item) => item.familyId);
    const membership = await FamilyMembership.findOne({
      familyId: { $in: familyIds }, userId: userId.toString(), status: "active", permissions: "view_location",
    }).select("_id").lean();
    if (membership) authorized.push(consent._id as Types.ObjectId);
  }
  return { allowed:authorized.length>0, consentIds:authorized };
}
router.get("/devices/:deviceId/current", route(async(req,res)=>{
  const user=actorId(req);
  if(!Types.ObjectId.isValid(req.params.deviceId)) throw AppError.notFound("Device not found");
  const deviceId=new Types.ObjectId(req.params.deviceId);
  const access=await locationAccess(deviceId,user,"current");
  if(!access.allowed) { await audit(req,"LOCATION_CURRENT_VIEW_DENIED",deviceId,undefined,undefined,"denied"); throw AppError.notFound("Location not available"); }
  const loc = await LocationRecord.findOne({ deviceId, ...(access.consentIds ? { consentId: { $in: access.consentIds } } : {}) })
    .sort({ capturedAt: -1 })
    .select("+coordinatesCiphertext +coordinatesIv +coordinatesTag")
    .lean() as unknown as LocationRecordSnapshot | null;
  await audit(req,"LOCATION_CURRENT_VIEWED",deviceId,loc?._id?String(loc._id):undefined,undefined);
  if(!loc){res.json({location:null,state:"UNAVAILABLE"});return;}
  const age=Date.now()-new Date(loc.capturedAt).getTime();
  const coordinates=decryptCoordinates(loc.coordinatesCiphertext,loc.coordinatesIv,loc.coordinatesTag);
  res.json({location:{...coordinates,accuracyM:loc.accuracyM,source:loc.source,capturedAt:loc.capturedAt,receivedAt:loc.receivedAt,quality:loc.quality,integrityStatus:loc.integrityStatus},state:age<=120000?"LIVE":"LAST_KNOWN",ageMs:age});
}));
router.get("/devices/:deviceId/last-known", route(async(req,res)=>{
  const user=actorId(req);
  if(!Types.ObjectId.isValid(req.params.deviceId)) throw AppError.notFound("Device not found");
  const deviceId=new Types.ObjectId(req.params.deviceId);
  const access=await locationAccess(deviceId,user,"last_known");
  if(!access.allowed) { await audit(req,"LOCATION_LAST_KNOWN_VIEW_DENIED",deviceId,undefined,undefined,"denied"); throw AppError.notFound("Last-known location not available"); }
  const loc = await LocationRecord.findOne({ deviceId, ...(access.consentIds ? { consentId: { $in: access.consentIds } } : {}) })
    .sort({ capturedAt: -1 })
    .select("+coordinatesCiphertext +coordinatesIv +coordinatesTag")
    .lean() as unknown as LocationRecordSnapshot | null;
  await audit(req,"LOCATION_LAST_KNOWN_VIEWED",deviceId,loc?._id?String(loc._id):undefined);
  if(!loc){res.json({location:null,state:"UNAVAILABLE"});return;}
  const coordinates=decryptCoordinates(loc.coordinatesCiphertext,loc.coordinatesIv,loc.coordinatesTag);
  res.json({location:{...coordinates,accuracyM:loc.accuracyM,source:loc.source,capturedAt:loc.capturedAt,receivedAt:loc.receivedAt,quality:loc.quality,integrityStatus:loc.integrityStatus},state:"LAST_KNOWN",ageMs:Date.now()-new Date(loc.capturedAt).getTime()});
}));
router.get("/devices/:deviceId/history", route(async(req,res)=>{
  const user=actorId(req);
  if(!Types.ObjectId.isValid(req.params.deviceId)) throw AppError.notFound("Device not found");
  const deviceId=new Types.ObjectId(req.params.deviceId);
  const access=await locationAccess(deviceId,user,"history");
  if(!access.allowed) { await audit(req,"LOCATION_HISTORY_VIEW_DENIED",deviceId,undefined,"history","denied"); throw AppError.notFound("Location history not available"); }
  const from=req.query.from?new Date(String(req.query.from)):new Date(Date.now()-24*60*60*1000);
  const to=req.query.to?new Date(String(req.query.to)):new Date();
  const requestedLimit=Number(req.query.limit);
  const limit=Number.isFinite(requestedLimit)&&requestedLimit>0?Math.max(1,Math.min(200,requestedLimit)):100;
  const before=req.query.before?new Date(String(req.query.before)):null;
  if(!Number.isFinite(from.getTime())||!Number.isFinite(to.getTime())||from>to||to.getTime()-from.getTime()>31*24*60*60*1000||(before&&!Number.isFinite(before.getTime()))) throw AppError.badRequest("Use a valid history range of 31 days or less and a valid before cursor.");
  const filter={deviceId,...(access.consentIds?{consentId:{$in:access.consentIds}}:{}),capturedAt:{$gte:from,$lte:to,...(before?{$lt:before}:{})}};
  const rows=await LocationRecord.find(filter).sort({capturedAt:-1}).limit(limit).select("+coordinatesCiphertext +coordinatesIv +coordinatesTag").lean();
  await audit(req,"LOCATION_HISTORY_VIEWED",deviceId,undefined,"history");
  const locations=rows.map(l=>({...decryptCoordinates(l.coordinatesCiphertext,l.coordinatesIv,l.coordinatesTag),accuracyM:l.accuracyM,source:l.source,capturedAt:l.capturedAt,quality:l.quality,integrityStatus:l.integrityStatus}));
  res.json({locations,nextCursor:rows.length===limit?new Date(rows[rows.length-1].capturedAt).toISOString():null});
}));

router.post("/sessions/:id/pause", route(async(req,res)=>{
  const owner=actorId(req);
  if(!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Session not found");
  const session=await TrackingSession.findOne({_id:req.params.id,ownerId:owner,status:"ACTIVE",expiresAt:{$gt:new Date()}});
  if(!session) throw AppError.notFound("Active session not found");
  session.status="PAUSED";await session.save();
  await audit(req,"TRACKING_SESSION_PAUSED",session.deviceId,String(session._id),session.purpose);
  res.json({success:true,status:session.status});
}));
router.post("/sessions/:id/resume", route(async(req,res)=>{
  const owner=actorId(req);
  if(!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Session not found");
  const session=await TrackingSession.findOne({_id:req.params.id,ownerId:owner,status:"PAUSED",expiresAt:{$gt:new Date()}});
  if(!session) throw AppError.notFound("Paused session not found");
  const device=await ownedDevice(String(session.deviceId),owner);
  if(session.purpose==="lost_device_recovery" && !await LostDeviceReport.exists({deviceId:device._id,verifiedOwnerId:owner,active:true})) throw AppError.forbidden("The recovery case is no longer active.");
  const consent=await LocationConsent.findOne({_id:session.consentId,deviceId:device._id,ownerId:owner,status:"GRANTED",expiresAt:{$gt:new Date()}});
  if(!consent) throw AppError.forbidden("Consent is no longer active.");
  session.status="ACTIVE";await session.save();
  await audit(req,"TRACKING_SESSION_RESUMED",session.deviceId,String(session._id),session.purpose);
  res.json({success:true,status:session.status});
}));
router.get("/providers/status", route(async(_req,res)=>{
  res.json({providers:getLocationProviderStatus()});
}));
router.patch("/admin/records/:id/legal-hold", route(async(req,res)=>{
  if(!["admin","super_admin"].includes(String(req.user?.role).toLowerCase())) throw AppError.forbidden("A platform administrator role is required.");
  if(!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Location record not found");
  const input=z.object({held:z.boolean(),reason:z.string().trim().min(10).max(500)}).parse(req.body);
  if(!input.held && String(req.user?.role).toLowerCase()!=="super_admin") throw AppError.forbidden("Only a super administrator may release a legal hold.");
  const record=await LocationRecord.findById(req.params.id).select("deviceId legalHold");
  if(!record) throw AppError.notFound("Location record not found");
  record.legalHold=input.held;await record.save();
  await LocationAccessAudit.create({actorId:actorId(req),deviceId:record.deviceId,action:input.held?"LOCATION_LEGAL_HOLD_APPLIED":"LOCATION_LEGAL_HOLD_RELEASED",resourceId:String(record._id),purpose:"legal_preservation",outcome:"success",metadata:{reason:input.reason}});
  res.json({success:true,legalHold:record.legalHold});
}));
router.get("/admin/audit", route(async(req,res)=>{
  if(!["admin","super_admin"].includes(String(req.user?.role).toLowerCase())) throw AppError.forbidden("A platform administrator role is required.");
  await LocationAccessAudit.create({actorId:actorId(req),action:"LOCATION_AUDIT_VIEWED",purpose:"administrative_review",outcome:"success",ipAddress:req.ip,userAgent:req.get("user-agent")?.slice(0,250)});
  const rows=await LocationAccessAudit.find({}).sort({createdAt:-1}).limit(200).select("+metadata").lean();
  res.json({events:rows});
}));
export default router;
