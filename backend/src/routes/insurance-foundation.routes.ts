import { Router, type Request, type Response, type NextFunction } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  resolveInsurerContext, listInsurerOrganizations, listInsurerInvitations, hasInsurerCapability, listInsurerMembers, acceptInsurerInvitation,
  inviteInsurerMember, changeInsurerMemberStatus, registerPolicyForVerification,
  listInsurerAudit, verifyInsurerAuditChain, getInsurerFoundationStatus, listPolicyVerificationRequests, listInsurerIntegrations, registerProspectiveIntegration, type InsurerContext, type InsurerRole,
} from "../services/insurance/insurerTenancy.service.js";

const router = Router();
router.use(authenticate);

type InsuranceRequest = Request & {
  user?: { id: string; organizationId?: string; email?: string; phone?: string; displayName?: string; emailVerified?: boolean; phoneVerified?: boolean };
  insurerContext?: InsurerContext;
};

function requestMeta(req: Request) {
  return { requestId:String(req.headers["x-request-id"] ?? ""), ipAddress:req.ip };
}

function identity(req:Request) {
  const user=(req as InsuranceRequest).user!;
  return {
    externalIdentityId:user.id,email:user.email,phone:user.phone,displayName:user.displayName,
    emailVerified:user.emailVerified===true,phoneVerified:user.phoneVerified===true,
  };
}

router.get("/organizations",async(req,res)=>{
  try {
    res.json({success:true,data:await listInsurerOrganizations(identity(req))});
  } catch(error) {
    fail(res,error);
  }
});

router.get("/invitations",async(req,res)=>{
  try {
    res.json({success:true,data:await listInsurerInvitations(identity(req))});
  } catch(error) {
    fail(res,error);
  }
});

router.use(async (req: Request,res: Response,next: NextFunction) => {
  try {
    const r=req as InsuranceRequest;
    if (!r.user?.id) {
      res.status(403).json({success:false,code:"INSURER_MEMBERSHIP_REQUIRED",message:"An authenticated account identity is required."});
      return;
    }
    const selectedOrganizationId=String(req.headers["x-insurer-organization-id"] ?? req.query.insurerOrganizationId ?? "");
    if (!selectedOrganizationId) {
      res.status(400).json({success:false,code:"INSURER_ORGANIZATION_SELECTION_REQUIRED",
        message:"Select an insurer organization from the authenticated account's membership list."});
      return;
    }
    const acceptingInvitation=req.path === "/members/accept-invitation";
    const context=await resolveInsurerContext(selectedOrganizationId,identity(req),acceptingInvitation);
    if (!context) {
      res.status(403).json({success:false,code:"INSURER_MEMBERSHIP_REQUIRED",message:"The account has no active membership in this insurer organization."});
      return;
    }
    if (context.operationalStatus !== "active" || context.verificationStatus !== "verified") {
      // Read-only status remains available to explain onboarding state.
      (r as any).insurerContext=context;
      if (req.method !== "GET" || !req.path.startsWith("/foundation")) {
        res.status(423).json({success:false,code:"INSURER_ORGANIZATION_NOT_VERIFIED",message:"The insurer organization is not verified and active. Sensitive operations are disabled."});
        return;
      }
    }
    (r as any).insurerContext=context;
    next();
  } catch(error) {
    // Known identity failures retain their correct 4xx response. Database,
    // migration and unexpected failures remain fail-closed as controlled 503s.
    fail(res,error);
  }
});

function context(req: Request): InsurerContext {
  return (req as InsuranceRequest).insurerContext!;
}
function actor(req: Request): string { return context(req).userId; }
function meta(req: Request) { return requestMeta(req); }
function fail(res: Response,error: unknown) {
  const code=error instanceof Error?error.message:"INSURANCE_OPERATION_FAILED";
  const known: Record<string,{status:number;message:string}> = {
    CAPABILITY_REQUIRED:{status:403,message:"The required insurer capability is not assigned."},
    ROLE_ASSIGNMENT_NOT_AUTHORIZED:{status:403,message:"This membership cannot assign insurer roles."},
    SELF_ROLE_ASSIGNMENT_DENIED:{status:403,message:"Users cannot assign or elevate their own insurer role."},
    ADMIN_ROLE_ASSIGNMENT_REQUIRES_GOVERNED_BOOTSTRAP:{status:403,message:"Additional insurer administrators require a separately governed bootstrap approval."},
    MEMBERSHIP_ALREADY_ACTIVE:{status:409,message:"This user already has an active insurer membership."},
    SELF_MEMBERSHIP_CHANGE_DENIED:{status:403,message:"Users cannot change their own insurer membership."},
    TARGET_USER_NOT_ACTIVE:{status:404,message:"The target user does not exist or is not active."},
    MEMBERSHIP_NOT_FOUND:{status:404,message:"Insurer membership not found."},
    LAST_INSURER_ADMIN_REQUIRED:{status:409,message:"The last active insurer administrator cannot be suspended or revoked."},
    INVALID_MEMBERSHIP_INPUT:{status:400,message:"The membership input is invalid."},
    INVALID_EXTERNAL_IDENTITY:{status:400,message:"The authenticated identity reference is invalid."},
    IDENTITY_ACCOUNT_DISABLED:{status:403,message:"The linked SIMTRACE account is not active."},
    IDENTITY_BINDING_CONFLICT:{status:409,message:"The verified contact details are already linked to a different account."},
    VERIFIED_CONTACT_REQUIRED:{status:403,message:"Verify an email address or phone number before using insurer organization services."},
    INVALID_MEMBERSHIP_ID:{status:400,message:"The membership identifier is invalid."},
    INVALID_POLICY_REFERENCE:{status:400,message:"A valid external policy reference is required."},
    INVALID_POLICY_COVERAGE_DETAILS:{status:400,message:"The policy coverage dates or device reference are invalid."},
    POLICY_VERIFICATION_RECORD_LOCKED:{status:409,message:"This policy verification record is already verified or is no longer editable."},
    INVITATION_NOT_FOUND_OR_EXPIRED:{status:404,message:"No valid insurer invitation was found for this account."},
    INVALID_INTEGRATION_INPUT:{status:400,message:"The integration registration details are invalid."},
    INTEGRATION_ALREADY_REGISTERED:{status:409,message:"This prospective integration is already registered."},
    MAKER_CHECKER_SEPARATION_VIOLATION:{status:403,message:"The assessor and checker must be different users."},
  };
  const entry=known[code]??{status:503,message:"The insurer security foundation is unavailable or not certified."};
  res.status(entry.status).json({success:false,code,message:entry.message});
}

router.get("/foundation/status",async(req,res)=>{
  try { res.json({success:true,data:await getInsurerFoundationStatus(context(req))}); }
  catch(e){fail(res,e);}
});
router.get("/members",async(req,res)=>{
  try {
    if(!hasInsurerCapability(context(req),"insurance.organization.manage") &&
       !hasInsurerCapability(context(req),"insurance.members.invite")) {
      res.status(403).json({success:false,code:"CAPABILITY_REQUIRED"}); return;
    }
    res.json({success:true,data:await listInsurerMembers(context(req))});
  } catch(e){fail(res,e);}
});
router.post("/members/accept-invitation",async(req,res)=>{
  try {
    const m=meta(req);
    const data=await acceptInsurerInvitation(context(req),m.requestId,m.ipAddress);
    res.json({success:true,data});
  } catch(e){fail(res,e);}
});
router.post("/members/invitations",async(req,res)=>{
  try {
    const roleKey=String(req.body?.roleKey||"") as InsurerRole;
    const data=await inviteInsurerMember({
      context:context(req),actorUserId:actor(req),targetEmail:String(req.body?.email||""),
      roleKey,...meta(req),
    });
    res.status(201).json({success:true,data});
  } catch(e){fail(res,e);}
});
router.patch("/members/:id/status",async(req,res)=>{
  try {
    const status=String(req.body?.status||"");
    if(!["suspended","revoked"].includes(status)) {
      res.status(400).json({success:false,code:"INVALID_MEMBERSHIP_STATUS"}); return;
    }
    const data=await changeInsurerMemberStatus({
      context:context(req),actorUserId:actor(req),membershipId:req.params.id,
      status:status as "suspended"|"revoked",...meta(req),
    });
    res.json({success:true,data});
  } catch(e){fail(res,e);}
});
router.get("/policies/verification-requests",async(req,res)=>{
  try { res.json({success:true,data:await listPolicyVerificationRequests(context(req))}); }
  catch(e){fail(res,e);}
});
router.post("/policies/verification-requests",async(req,res)=>{
  try {
    const data=await registerPolicyForVerification({
      context:context(req),actorUserId:actor(req),
      externalPolicyReference:String(req.body?.externalPolicyReference||""),
      coverageStart:req.body?.coverageStart?String(req.body.coverageStart):undefined,
      coverageEnd:req.body?.coverageEnd?String(req.body.coverageEnd):undefined,
      coveredDeviceReference:req.body?.coveredDeviceReference?String(req.body.coveredDeviceReference):undefined,
      ...meta(req),
    });
    res.status(201).json({success:true,data,notice:"Pending verification only. This request does not establish insurer-confirmed coverage."});
  } catch(e){fail(res,e);}
});
router.get("/integrations",async(req,res)=>{
  try { res.json({success:true,data:await listInsurerIntegrations(context(req))}); }
  catch(e){fail(res,e);}
});
router.post("/integrations/prospective",async(req,res)=>{
  try {
    const data=await registerProspectiveIntegration({
      context:context(req),actorUserId:actor(req),providerKey:String(req.body?.providerKey||""),
      displayName:String(req.body?.displayName||""),...meta(req),
    });
    res.status(201).json({success:true,data,notice:"Prospective onboarding record only. No partner connection or live integration has been activated."});
  } catch(e){fail(res,e);}
});
router.use("/evidence",(_req,res)=>res.status(503).json({
  success:false,code:"PRIVATE_EVIDENCE_STORAGE_NOT_CONFIGURED",
  message:"Evidence upload and retrieval remain disabled until private storage, malware scanning and authenticated retrieval are configured and tested.",
}));
router.get("/audit",async(req,res)=>{
  try {
    if(!hasInsurerCapability(context(req),"insurance.audit.read")) {
      res.status(403).json({success:false,code:"CAPABILITY_REQUIRED"}); return;
    }
    res.json({success:true,data:await listInsurerAudit(context(req),Number(req.query.limit||100))});
  } catch(e){fail(res,e);}
});
router.get("/audit/verify",async(req,res)=>{
  try {
    if(!hasInsurerCapability(context(req),"insurance.audit.read")) {
      res.status(403).json({success:false,code:"CAPABILITY_REQUIRED"}); return;
    }
    const result=await verifyInsurerAuditChain(context(req));
    res.status(result.valid?200:409).json({success:result.valid,data:result});
  } catch(e){fail(res,e);}
});
router.get("/audit/verify",async(req,res)=>{
  try {
    if(!hasInsurerCapability(context(req),"insurance.audit.read")) {
      res.status(403).json({success:false,code:"CAPABILITY_REQUIRED"}); return;
    }
    const result=await verifyInsurerAuditChain(context(req));
    res.status(result.valid?200:409).json({success:result.valid,data:result});
  } catch(e){fail(res,e);}
});

// Explicit server-side release gates. These are not client-side visibility controls.
router.use("/claims",(_req,res)=>res.status(503).json({
  success:false,code:"INSURER_SECURITY_FOUNDATION_NOT_CERTIFIED",
  message:"Operational claims processing is disabled pending independent insurer tenancy, authorization, maker-checker and policy verification certification.",
}));
router.use("/settlements",(_req,res)=>res.status(503).json({
  success:false,code:"INSURER_SECURITY_FOUNDATION_NOT_CERTIFIED",
  message:"Settlement authorization and payment execution are disabled.",
}));

export default router;
