import { StorageService } from "./storage.service";

export type ClassificationLevel = "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED" | "TOP_SECRET";
export type DocumentType = "CASE_REPORT" | "EVIDENCE" | "IMAGE" | "VIDEO" | "AUDIO" | "LOCATION_DATA" | "DEVICE_EXPORT" | "LEGAL_DOCUMENT";
export type EvidenceStatus = "COLLECTED" | "VERIFIED" | "UNDER_REVIEW" | "SUBMITTED" | "ARCHIVED";
export type CustodyAction = "CREATED" | "VIEWED" | "TRANSFERRED" | "DOWNLOADED" | "UPDATED" | "ARCHIVED";

export interface DocumentRecord {
  id: string;
  organizationId: string;
  caseId: string;
  uploadedBy: string;
  documentType: DocumentType;
  fileName: string;
  storagePath: string;
  fileSize: number;
  mimeType: string;
  hash: string;
  classificationLevel: ClassificationLevel;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceItem {
  id: string;
  caseId: string;
  documentId: string;
  evidenceType: string;
  description: string;
  collectedBy: string;
  collectedAt: string;
  location: string;
  status: EvidenceStatus;
  hash: string;
  createdAt: string;
}

export interface CustodyLog {
  id: string;
  evidenceId: string;
  userId: string;
  userRole: string;
  action: CustodyAction;
  location: string;
  notes: string;
  timestamp: string;
}

// In-Memory Repository for Evidence & Custody
const documentStore: DocumentRecord[] = [];
const evidenceStore: EvidenceItem[] = [];
const custodyLogStore: CustodyLog[] = [];

export class EvidenceService {
  /**
   * Registers a new document and corresponding evidence item with chain of custody initiation.
   */
  public static async registerEvidence(_params: {
    organizationId: string; caseId: string; uploadedBy: string; userRole: string;
    documentType: DocumentType; fileName: string; fileBuffer: Buffer; mimeType: string;
    classificationLevel: ClassificationLevel; evidenceType: string; description: string; location: string;
  }): Promise<{ document: DocumentRecord; evidence: EvidenceItem; custodyLog: CustodyLog }> {
    // Legacy in-memory registration is disabled. The canonical evidence API is the
    // authenticated MongoDB-backed /api/devices/:id/evidence workflow.
    return StorageService.uploadFile() as unknown as Promise<{ document: DocumentRecord; evidence: EvidenceItem; custodyLog: CustodyLog }>;
  }

  /**
   * Logs a chain of custody action (VIEWED, TRANSFERRED, DOWNLOADED, etc.)
   */
  public static logCustodyAction(params: {
    evidenceId: string;
    userId: string;
    userRole: string;
    action: CustodyAction;
    location: string;
    notes: string;
  }): CustodyLog {
    void params;
    throw new Error("In-memory custody logging is disabled. Use the persistent, hash-linked evidence custody API.");
  }

  /**
   * Searches evidence items with multi-parameter filtering.
   */
  public static searchEvidence(query: {
    caseId?: string;
    search?: string;
    status?: EvidenceStatus;
    classification?: ClassificationLevel;
  }): EvidenceItem[] {
    return evidenceStore.filter((ev) => {
      if (query.caseId && ev.caseId !== query.caseId) return false;
      if (query.status && ev.status !== query.status) return false;

      if (query.search) {
        const term = query.search.toLowerCase();
        const matchesType = ev.evidenceType.toLowerCase().includes(term);
        const matchesDesc = ev.description.toLowerCase().includes(term);
        const matchesCollector = ev.collectedBy.toLowerCase().includes(term);
        const matchesId = ev.id.toLowerCase().includes(term) || ev.caseId.toLowerCase().includes(term);
        if (!matchesType && !matchesDesc && !matchesCollector && !matchesId) return false;
      }

      return true;
    });
  }

  public static getCustodyLogs(evidenceId: string): CustodyLog[] {
    return custodyLogStore.filter((log) => log.evidenceId === evidenceId);
  }

  public static getEvidenceById(id: string): EvidenceItem | undefined {
    return evidenceStore.find((e) => e.id === id);
  }

  public static getDocumentById(id: string): DocumentRecord | undefined {
    return documentStore.find((d) => d.id === id);
  }

  public static getAllDocuments(): DocumentRecord[] {
    return documentStore;
  }
}
