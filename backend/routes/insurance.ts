// routes/insurance.ts - Insurance Tech API endpoints
import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { authenticate, requireAdmin } from "../middleware/auth.js";
import {
  createInsurancePolicy,
  getInsurancePolicy,
  getPoliciesByUser,
  updatePolicyStatus,
  createInsuranceClaim,
  getInsuranceClaim,
  getClaimsByUser,
  updateClaimStatus,
  addClaimEvidence,
  markDeviceRecovered,
  getInsuranceStatistics,
  getProviderStatistics,
  checkPolicyExpiry,
  renewPolicy,
} from "../services/insurance.js";

interface ZodErrorLike {
  issues: Array<{ message: string; path: (string | number)[] }>;
}

const router = Router();

interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

// ── Policy Management ─────────────────────────────────────────────────────────────
router.post("/policies", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const schema = z.object({
      provider: z.string(),
      providerId: z.string(),
      coverageType: z.enum(["theft", "damage", "loss", "comprehensive"]),
      devices: z.array(z.string()),
      premium: z.number(),
      currency: z.string().default("KES"),
      deductible: z.number().default(0),
      coverageLimit: z.number(),
      startDate: z.date(),
      endDate: z.date(),
    });

    schema.parse(req.body);
    return res.status(503).json({
      error: "Policy issuance is unavailable: an insurer-authoritative verification and issuance integration has not been approved or certified.",
      code: "INSURER_INTEGRATION_NOT_CERTIFIED",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") return res.status(400).json({ error: (err as unknown as ZodErrorLike).issues });
    next(err);
  }
});

router.get("/policies/:id", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const policy = await getInsurancePolicy(id as string, req.user!.id);

    if (!policy) {
      return res.status(404).json({ error: "Policy not found" });
    }

    res.json(policy);
  } catch (err) { next(err); }
});

router.get("/policies", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const policies = await getPoliciesByUser(req.user!.id);
    res.json({ policies, count: policies.length });
  } catch (err) { next(err); }
});

router.patch("/policies/:id/status", authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const schema = z.object({
      status: z.enum(["active", "expired", "cancelled", "pending"]),
    });

    schema.parse(req.body);
    return res.status(503).json({
      error: "Insurer policy administration is disabled until insurer organization tenancy, capability checks and maker-checker authorization are certified.",
      code: "INSURER_TENANCY_NOT_CERTIFIED",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") return res.status(400).json({ error: (err as unknown as ZodErrorLike).issues });
    next(err);
  }
});

router.post("/policies/:id/renew", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const schema = z.object({
      newEndDate: z.date(),
    });

    schema.parse(req.body);
    return res.status(503).json({
      error: "Policy renewal requires authoritative insurer approval and is not enabled.",
      code: "INSURER_INTEGRATION_NOT_CERTIFIED",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") return res.status(400).json({ error: (err as unknown as ZodErrorLike).issues });
    next(err);
  }
});

// ── Claim Management ─────────────────────────────────────────────────────────────
router.post("/claims", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    return res.status(503).json({
      error: "Operational claim submission is disabled until insurer tenancy, identity, authorization, maker-checker and policy verification are independently certified.",
      code: "INSURER_SECURITY_FOUNDATION_NOT_CERTIFIED",
    });
    const schema = z.object({
      policyId: z.string(),
      deviceId: z.string(),
      claimType: z.enum(["theft", "damage", "loss"]),
      incidentDate: z.date(),
      incidentLocation: z.object({
        lat: z.number().optional(),
        lng: z.number().optional(),
        address: z.string().optional(),
      }).optional(),
      description: z.string(),
      policeReportNumber: z.string().optional(),
      policeStation: z.string().optional(),
      claimedAmount: z.number(),
      currency: z.string().default("KES"),
    }).strict();

    const data = schema.parse(req.body);
    const claim = await createInsuranceClaim({
      ...data,
      userId: req.user!.id,
    });

    res.status(201).json(claim);
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") return res.status(400).json({ error: (err as unknown as ZodErrorLike).issues });
    next(err);
  }
});

router.get("/claims/:id", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const claim = await getInsuranceClaim(id as string, req.user!.id);

    if (!claim) {
      return res.status(404).json({ error: "Claim not found" });
    }

    res.json(claim);
  } catch (err) { next(err); }
});

router.get("/claims", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const claims = await getClaimsByUser(req.user!.id);
    res.json({ claims, count: claims.length });
  } catch (err) { next(err); }
});

router.patch("/claims/:id/status", authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const schema = z.object({
      status: z.enum(["submitted", "under_review", "investigating", "approved", "rejected", "paid", "closed"]),
      assessmentNotes: z.string().optional(),
      approvedAmount: z.number().optional(),
    });

    schema.parse(req.body);
    return res.status(503).json({
      error: "Insurer claim decisions are disabled until insurer tenancy, assigned-claim permissions and maker-checker controls are certified.",
      code: "INSURER_TENANCY_NOT_CERTIFIED",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") return res.status(400).json({ error: (err as unknown as ZodErrorLike).issues });
    next(err);
  }
});

router.post("/claims/:id/evidence", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const schema = z.object({
      type: z.string().min(1).max(60),
      storageKey: z.string().min(8).max(240).regex(/^[a-zA-Z0-9/_-]+$/),
      description: z.string().min(1).max(500),
    }).strict();

    schema.parse(req.body);
    return res.status(503).json({
      error: "Evidence uploads are unavailable until private authenticated storage, content validation, malware scanning and controlled retrieval are deployed.",
      code: "PRIVATE_EVIDENCE_STORAGE_NOT_CONFIGURED",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") return res.status(400).json({ error: (err as unknown as ZodErrorLike).issues });
    next(err);
  }
});

router.post("/claims/:id/recovered", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    return res.status(503).json({
      error: "Claim recovery mutation is disabled until insurer tenancy and assigned-claim authorization are certified.",
      code: "INSURER_SECURITY_FOUNDATION_NOT_CERTIFIED",
    });
    const { id } = req.params;
    const claim = await markDeviceRecovered(id as string, req.user!.id);
    res.json(claim);
  } catch (err) { next(err); }
});

// ── Statistics ───────────────────────────────────────────────────────────────────
router.get("/stats", authenticate, requireAdmin, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    return res.status(503).json({
      error: "Insurer analytics are disabled until organization-scoped reporting is certified.",
      code: "INSURER_TENANCY_NOT_CERTIFIED",
    });
  } catch (err) { next(err); }
});

router.get("/stats/provider/:providerId", authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    return res.status(503).json({
      error: "Provider analytics are disabled until verified insurer identity and tenant-scoped reporting are available.",
      code: "INSURER_TENANCY_NOT_CERTIFIED",
    });
  } catch (err) { next(err); }
});

// ── Policy Expiry Check ─────────────────────────────────────────────────────────
router.post("/check-expiry", authenticate, requireAdmin, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    return res.status(503).json({
      error: "Policy expiry mutation is disabled until insurer-authoritative policy lifecycle management is certified.",
      code: "INSURER_SECURITY_FOUNDATION_NOT_CERTIFIED",
    });
    const result = await checkPolicyExpiry();
    res.json(result);
  } catch (err) { next(err); }
});

export default router;
