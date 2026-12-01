export type ExternalVerificationResult =
  | { status:"completed"; result:"reported_lost"|"reported_stolen"|"suspicious"|"disputed"|"restricted"|"no_adverse_record"; providerCode:string; providerReference:string; checkedAt:Date; validUntil?:Date; message:string }
  | { status:"unavailable"|"invalid"|"manual_review"; providerCode:string; providerReference?:string; checkedAt:Date; message:string };
export interface BusinessVerificationProvider {
  readonly code:string;
  verify(input:{normalizedIdentifier:string;purpose:string;organizationId:string;idempotencyKey:string}):Promise<ExternalVerificationResult>;
  healthCheck():Promise<{status:"healthy"|"unavailable"|"unconfigured";checkedAt:Date;detail?:string}>;
}
