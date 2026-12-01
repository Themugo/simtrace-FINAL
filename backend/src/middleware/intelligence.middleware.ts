import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from './auth.middleware.js';
import { AppError } from '../utils/AppError.js';
import { validateIntelligenceAccess } from '../security/intelligence-policy.js';
export function requireIntelligenceAccess(req:AuthenticatedRequest,_res:Response,next:NextFunction):void{
 const result=validateIntelligenceAccess({role:req.user?.role,purpose:String(req.header('x-intelligence-purpose')||''),sensitivity:String(req.header('x-intelligence-sensitivity')||'STANDARD'),authorization:String(req.header('x-intelligence-authorization')||''),consent:String(req.header('x-intelligence-consent')||'')});
 if(!result.allowed)return next(AppError.forbidden(result.reason)); next();
}
