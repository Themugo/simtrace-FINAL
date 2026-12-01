import { Router, RequestHandler, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { z } from "zod";
import { authenticate, AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { FamilyConsent, FamilyMembership, FamilyAccessAudit } from "../models/familySafety.model.js";
import { PersonalPreferences, PersonalSafetyIncident } from "../models/personalSafety.model.js";
import { enqueueNotification } from "../services/notification.service.js";
import { AppError } from "../utils/AppError.js";

const router = Router();
router.use(authenticate, requirePersistedAccount);
type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
const route = (fn: Handler): RequestHandler => (req,res,next) => { void fn(req as AuthenticatedRequest,res,next).catch(next); };
const actor = (req: AuthenticatedRequest) => { const id=req.user?.id; if(!id || !Types.ObjectId.isValid(id)) throw AppError.unauthorized(); return id; };
const preferencesSchema = z.object({
  displayName:z.string().trim().max(100).optional(), language:z.string().trim().min(2).max(12).optional(), timezone:z.string().trim().min(3).max(64).optional(),
  preferredChannel:z.enum(["in_app","push","sms","email"]).optional(),
  notificationChannels:z.object({inApp:z.boolean(),push:z.boolean(),sms:z.boolean(),email:z.boolean()}).partial().optional(),
  quietHours:z.object({enabled:z.boolean(),start:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),end:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)}).optional(),
  privacy:z.object({profileVisibility:z.enum(["private","family"]),shareActivity:z.boolean(),locationSharingDefault:z.enum(["off","ask_each_time"])}).partial().optional(),
  emergency:z.object({notifyGuardians:z.boolean(),escalationEnabled:z.boolean()}).partial().optional(),
}).strict();

router.get("/preferences", route(async(req,res)=>{
  const userId=actor(req); const doc=await PersonalPreferences.findOne({userId}).lean();
  res.json({preferences:doc || {userId,language:"en",timezone:"Africa/Nairobi",preferredChannel:"in_app",notificationChannels:{inApp:true,push:true,sms:false,email:true},quietHours:{enabled:false,start:"22:00",end:"07:00"},privacy:{profileVisibility:"private",shareActivity:false,locationSharingDefault:"off"},emergency:{panicEnabled:true,notifyGuardians:true,escalationEnabled:true}}});
}));
router.patch("/preferences", route(async(req,res)=>{
  const userId=actor(req), patch=preferencesSchema.parse(req.body);
  const preferences=await PersonalPreferences.findOneAndUpdate({userId},{$set:{...patch,updatedAt:new Date()}},{upsert:true,new:true,runValidators:true,setDefaultsOnInsert:true}).lean();
  await FamilyAccessAudit.create({actorUserId:userId,action:"personal.preferences.updated",metadata:{changedFields:Object.keys(patch)}});
  res.json({preferences});
}));

async function authorizedGuardians(subjectUserId:string) {
  const consents:any[]=await FamilyConsent.find({userId:subjectUserId,status:"active",permissions:{$in:["emergency_assistance","receive_safety_alerts"]},$or:[{expiresAt:{$exists:false}},{expiresAt:null},{expiresAt:{$gt:new Date()}}]}).select("_id familyId grantedToUserId permissions expiresAt").lean();
  const recipients:string[]=[];
  for(const c of consents){
    const member=await FamilyMembership.findOne({familyId:c.familyId,userId:c.grantedToUserId,role:"guardian",status:"active",consentId:c._id}).select("_id").lean();
    if(member) recipients.push(String(c.grantedToUserId));
  }
  return [...new Set(recipients)];
}
async function createIncident(input:{type:any;subjectUserId:string;reporterUserId:string;relationshipId?:string;authorizationBasis:"self"|"active_guardian_emergency_assistance";description?:string;deviceId?:string;location?:any;idempotencyKey:string}) {
  const incidentRef=`SIM-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${randomUUID().slice(0,8).toUpperCase()}`;
  const scopedIdempotencyKey=`${input.reporterUserId}:${input.idempotencyKey}`;
  try {
    return await PersonalSafetyIncident.create({ ...input, idempotencyKey:scopedIdempotencyKey, incidentRef, status:"submitted", timeline:[{action:"submitted",actorUserId:input.reporterUserId,at:new Date(),note:input.authorizationBasis==="self"?"Self-reported":"Guardian submitted under active emergency-assistance permission"}] });
  } catch(e:any) { if(e?.code===11000){ const existing=await PersonalSafetyIncident.findOne({idempotencyKey:scopedIdempotencyKey}); if(existing)return existing; } throw e; }
}
async function notifyIncident(incident:any, recipients:string[]) {
  if(!recipients.length) return {accepted:false,reason:"no_authorized_guardians"};
  return enqueueNotification({eventType:`personal_safety.${incident.type}`,source:"personal-safety",recipients,title:incident.type==="panic"?"Emergency alert":"Family safety incident",message:"An authorized SIMTRACE safety event requires your attention. Sign in to view details.",severity:"critical",notificationType:"SECURITY_ALERT",resourceId:String(incident._id),resourceUrl:"/personal/emergency",requiresAcknowledgement:true,escalationAfterSeconds:180,idempotencyKey:`personal-safety:${incident._id}`,payload:{incidentId:String(incident._id),incidentRef:incident.incidentRef,subjectUserId:incident.subjectUserId}});
}

router.post("/panic", route(async(req,res)=>{
  const userId=actor(req), input=z.object({panicType:z.enum(["personal","medical","attack","other"]).default("personal"),description:z.string().trim().max(1000).optional(),deviceId:z.string().regex(/^[a-f\d]{24}$/i).optional(),idempotencyKey:z.string().min(8).max(128)}).parse(req.body);
  const prefs:any=await PersonalPreferences.findOne({userId}).lean();
  const incident=await createIncident({type:"panic",subjectUserId:userId,reporterUserId:userId,authorizationBasis:"self",description:input.description,deviceId:input.deviceId,idempotencyKey:input.idempotencyKey});
  const recipients=prefs?.emergency?.notifyGuardians===false?[]:await authorizedGuardians(userId);
  const delivery=await notifyIncident(incident,recipients);
  await FamilyAccessAudit.create({actorUserId:userId,subjectUserId:userId,action:"personal_safety.panic.activated",resourceId:String(incident._id),metadata:{incidentRef:incident.incidentRef,guardianRecipientCount:recipients.length,notificationAccepted:delivery.accepted}});
  res.status(201).json({incident:{id:String(incident._id),incidentRef:incident.incidentRef,status:incident.status,createdAt:incident.createdAt},guardianNotifications:delivery,warning:recipients.length?undefined:"No eligible appointed guardian with emergency-alert permission was found. Use local emergency services if immediate help is required."});
}));

router.post("/incidents/on-behalf", route(async(req,res)=>{
  const reporterUserId=actor(req), input=z.object({subjectUserId:z.string().refine(Types.ObjectId.isValid),type:z.enum(["missing_person","attack","stolen_phone","lost_phone","other_emergency"]),description:z.string().trim().min(10).max(3000),deviceId:z.string().regex(/^[a-f\d]{24}$/i).optional(),idempotencyKey:z.string().min(8).max(128)}).parse(req.body);
  if(input.subjectUserId===reporterUserId) throw AppError.badRequest("Use the self-reporting workflow for your own incident.");
  const consents:any[]=await FamilyConsent.find({userId:input.subjectUserId,grantedToUserId:reporterUserId,status:"active",permissions:"emergency_assistance",$or:[{expiresAt:{$exists:false}},{expiresAt:null},{expiresAt:{$gt:new Date()}}]}).select("_id familyId").lean();
  let relationship:any=null;
  for(const consent of consents){ relationship=await FamilyMembership.findOne({familyId:consent.familyId,userId:reporterUserId,role:"guardian",status:"active",consentId:consent._id}); if(relationship) break; }
  if(!relationship) throw AppError.forbidden("An active guardian relationship with emergency-assistance permission is required.");
  const incident=await createIncident({type:input.type,subjectUserId:input.subjectUserId,reporterUserId,relationshipId:String(relationship._id),authorizationBasis:"active_guardian_emergency_assistance",description:input.description,deviceId:input.deviceId,idempotencyKey:input.idempotencyKey});
  const recipients=await authorizedGuardians(input.subjectUserId);
  const delivery=await notifyIncident(incident,[...recipients,input.subjectUserId]);
  await FamilyAccessAudit.create({actorUserId:reporterUserId,subjectUserId:input.subjectUserId,action:"personal_safety.incident.reported_on_behalf",resourceId:String(incident._id),metadata:{type:input.type,authorizationBasis:"active_guardian_emergency_assistance",relationshipId:String(relationship._id)}});
  res.status(201).json({incident:{id:String(incident._id),incidentRef:incident.incidentRef,type:incident.type,subjectUserId:incident.subjectUserId,reporterUserId:incident.reporterUserId,status:incident.status,createdAt:incident.createdAt},notification:delivery});
}));

router.get("/incidents", route(async(req,res)=>{
  const userId=actor(req); const rows=await PersonalSafetyIncident.find({$or:[{subjectUserId:userId},{reporterUserId:userId}]}).sort({createdAt:-1}).limit(100).select("incidentRef type subjectUserId reporterUserId authorizationBasis status createdAt updatedAt timeline").lean();
  res.json({incidents:rows});
}));
router.post("/incidents/:id/acknowledge", route(async(req,res)=>{
  const userId=actor(req), id=req.params.id; if(!Types.ObjectId.isValid(id)) throw AppError.notFound("Incident not found");
  const incident:any=await PersonalSafetyIncident.findById(id); if(!incident) throw AppError.notFound("Incident not found");
  const consent:any=await FamilyConsent.findOne({userId:incident.subjectUserId,grantedToUserId:userId,status:"active",permissions:{$in:["emergency_assistance","receive_safety_alerts"]},$or:[{expiresAt:{$exists:false}},{expiresAt:null},{expiresAt:{$gt:new Date()}}]}).select("_id familyId").lean();
  const activeGuardian=consent?await FamilyMembership.exists({familyId:consent.familyId,userId,role:"guardian",status:"active",consentId:consent._id}):false;
  const authorized=incident.subjectUserId===userId||incident.reporterUserId===userId||Boolean(activeGuardian);
  if(!authorized) throw AppError.forbidden();
  if(!incident.acknowledgedBy.includes(userId)){incident.acknowledgedBy.push(userId);incident.timeline.push({action:"acknowledged",actorUserId:userId,at:new Date(),note:"Incident acknowledgement"});incident.updatedAt=new Date();await incident.save();}
  res.json({acknowledged:true,incidentRef:incident.incidentRef});
}));
export default router;
