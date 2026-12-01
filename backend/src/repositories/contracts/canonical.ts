export interface OrganizationRepository { get(id: string): Promise<unknown | null>; create(input: Record<string, unknown>): Promise<unknown>; update(id: string, patch: Record<string, unknown>): Promise<unknown | null>; list(limit?: number): Promise<unknown[]>; }
export interface UserRepository { get(id: string): Promise<unknown | null>; upsert(input: Record<string, unknown>): Promise<unknown>; }
export interface RoleRepository { get(orgId: string, id: string): Promise<unknown | null>; list(orgId: string): Promise<unknown[]>; }
export interface CaseRepository { get(orgId: string, id: string): Promise<unknown | null>; create(input: Record<string, unknown>): Promise<unknown>; update(orgId: string,id: string,patch: Record<string,unknown>): Promise<unknown|null>; list(orgId:string,filters?:Record<string,unknown>):Promise<unknown[]>; }
export interface EvidenceRepository { get(orgId: string, id: string): Promise<unknown | null>; create(input: Record<string, unknown>): Promise<unknown>; list(orgId:string,caseId?:string):Promise<unknown[]>; }
export interface DeviceRepository { get(orgId: string, id: string): Promise<unknown | null>; upsert(input: Record<string, unknown>): Promise<unknown>; list(orgId:string):Promise<unknown[]>; }
export interface SimRepository { get(orgId: string, id: string): Promise<unknown | null>; upsert(input: Record<string, unknown>): Promise<unknown>; list(orgId:string):Promise<unknown[]>; }
export interface TelecomRepository { list(orgId: string, filters?: Record<string, unknown>): Promise<unknown[]>; create(input: Record<string, unknown>): Promise<unknown>; }
export interface LocationRepository { list(orgId: string, filters?: Record<string, unknown>): Promise<unknown[]>; create(input: Record<string, unknown>): Promise<unknown>; }
export interface AlertRepository { get(orgId:string,id:string):Promise<unknown|null>; list(orgId: string, filters?: Record<string, unknown>): Promise<unknown[]>; create(input: Record<string, unknown>): Promise<unknown>; update(orgId:string,id:string,patch:Record<string,unknown>):Promise<unknown|null>; }
export interface InvestigationRepository { get(orgId: string, id: string): Promise<unknown | null>; create(input: Record<string, unknown>): Promise<unknown>; list(orgId:string):Promise<unknown[]>; }
export interface ReportRepository { get(orgId: string, id: string): Promise<unknown | null>; create(input: Record<string, unknown>): Promise<unknown>; list(orgId:string):Promise<unknown[]>; }
export interface SubscriptionRepository { get(orgId: string): Promise<unknown | null>; }
export interface AuditRepository { append(event: Record<string, unknown>): Promise<void>; list(orgId:string,limit?:number):Promise<unknown[]>; }
