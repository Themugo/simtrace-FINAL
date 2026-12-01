/** Canonical domain primitives. Persistence-specific row shapes stay inside repositories. */
export type OrganizationId = string;
export type UserId = string;
export type CaseId = string;
export type EvidenceId = string;
export type DeviceId = string;
export type SimId = string;
export type InvestigationId = string;
export type ReportId = string;
export type AlertId = string;
export type EntityId = string;

export interface OrganizationContext { organizationId: OrganizationId; userId: UserId; role: string; }
export interface PageRequest { limit?: number; cursor?: string; }
export interface DateRange { from?: Date; to?: Date; }
export interface TenantQuery extends PageRequest { organizationId: OrganizationId; }
export interface JsonObject { [key: string]: unknown; }

export interface Organization { id:string; name:string; slug:string; type:string; status:string; ownerUserId:string|null; createdAt:Date; updatedAt:Date; }
export interface User { id:string; email:string|null; phone:string|null; displayName:string|null; avatarUrl:string|null; status:string; createdAt:Date; updatedAt:Date; }
export interface Case { id:string; organizationId:string; caseNumber:string; title:string; description:string|null; status:string; priority:string; openedBy:string|null; openedAt:Date; closedAt:Date|null; metadata:JsonObject; createdAt:Date; updatedAt:Date; }
export interface Evidence { id:string; organizationId:string; caseId:string|null; investigationId:string|null; evidenceNumber:string; evidenceType:string; title:string|null; description:string|null; status:string; storageUri:string|null; originalSha256:string|null; currentSha256:string|null; operatorId:string|null; acquiredAt:Date|null; metadata:JsonObject; createdAt:Date; updatedAt:Date; }
export interface Device { id:string; organizationId:string; deviceKey:string; imei:string|null; manufacturer:string|null; model:string|null; serialNumber:string|null; status:string; riskScore:number; metadata:JsonObject; createdAt:Date; updatedAt:Date; }
export interface Sim { id:string; organizationId:string; trackingId:string; iccid:string|null; imsi:string|null; msisdn:string|null; operatorId:string|null; status:string; metadata:JsonObject; createdAt:Date; updatedAt:Date; }
