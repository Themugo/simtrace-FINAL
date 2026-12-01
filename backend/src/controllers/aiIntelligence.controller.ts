import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { AIIntelligenceService, type AIActor } from "../ai/services/aiIntelligence.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { AppError } from "../utils/AppError.js";

function actor(req: AuthenticatedRequest): AIActor {
  if (!req.user?.id) throw AppError.unauthorized("Authenticated user identity is required");
  return { id: req.user.id, role: req.user.role, organizationId: req.user.organizationId };
}

export class AIIntelligenceController {
  static async capabilities(_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, { capabilities: AIIntelligenceService.catalog(), externalProviderProcessing: false }, "AI capability catalogue retrieved"); }
    catch (error) { next(error); }
  }

  static async governance(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, AIIntelligenceService.governance(actor(req)), "AI governance status retrieved"); }
    catch (error) { next(error); }
  }

  static async overview(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, await AIIntelligenceService.overview(actor(req)), "AI intelligence overview retrieved"); }
    catch (error) { next(error); }
  }

  static async list(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, { analyses: await AIIntelligenceService.list(actor(req)) }, "AI analyses retrieved"); }
    catch (error) { next(error); }
  }

  static async create(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const record = await AIIntelligenceService.create(actor(req), {
        capability: req.body?.capability,
        sourceId: req.body?.sourceId,
        purpose: req.body?.purpose,
        partnerId: req.body?.partnerId,
        idempotencyKey: String(req.header("idempotency-key") || "").trim() || undefined,
        access: {
          sensitivity: String(req.header("x-intelligence-sensitivity") || "STANDARD"),
          authorization: String(req.header("x-intelligence-authorization") || ""),
          consent: String(req.header("x-intelligence-consent") || ""),
        },
      });
      sendSuccess(res, { analysis: record }, "AI analysis completed and validation recorded", 201);
    } catch (error) { next(error); }
  }

  static async get(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, { analysis: await AIIntelligenceService.get(actor(req), req.params.id) }, "AI analysis retrieved"); }
    catch (error) { next(error); }
  }

  static async reviewHistory(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, { reviews: await AIIntelligenceService.reviewHistory(actor(req), req.params.id) }, "AI human review history retrieved"); }
    catch (error) { next(error); }
  }

  static async reviewQueue(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, { reviews: await AIIntelligenceService.reviewQueue(actor(req)) }, "Human review queue retrieved"); }
    catch (error) { next(error); }
  }

  static async review(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AIIntelligenceService.review(actor(req), req.params.id, req.body?.decision, req.body?.notes);
      sendSuccess(res, result, "Human review decision recorded");
    } catch (error) { next(error); }
  }
}
