/**
 * Contract only. No Sentinel network/database integration is performed here.
 * This defines the stable boundary that a future Sentinel adapter must implement.
 */
export interface SentinelCaseContext {
  caseId: string;
  organizationId: string;
  title?: string;
  status?: string;
}

export interface SimTraceIntelligenceReference {
  referenceId: string;
  type: "device" | "sim" | "telecom" | "network" | "location" | "alert";
  organizationId: string;
  label?: string;
  source: "simtrace";
}

export interface IntelligenceEvidenceLink {
  caseId: string;
  intelligence: SimTraceIntelligenceReference;
  purpose: "context" | "lead" | "corroboration" | "evidence-reference";
  createdBy: string;
}

export interface SentinelIntegrationAdapter {
  linkIntelligenceToCase(link: IntelligenceEvidenceLink): Promise<{ linkId: string }>;
  getCaseContext(caseId: string, organizationId: string): Promise<SentinelCaseContext | null>;
}

export const SENTINEL_BRIDGE_VERSION = "1.0-contract";
