export interface PrivateEvidenceUploadRequest {
  insurerOrganizationId: string;
  ownerUserId: string;
  originalFilename: string;
  declaredMimeType: string;
  byteSize: number;
}

export interface PrivateEvidenceUploadIntent {
  storageKey: string;
  uploadUrl: string;
  expiresAt: string;
}

export interface PrivateEvidenceStorageAdapter {
  createUploadIntent(input: PrivateEvidenceUploadRequest): Promise<PrivateEvidenceUploadIntent>;
  createDownloadIntent(storageKey: string, insurerOrganizationId: string, actorUserId: string): Promise<{ url: string; expiresAt: string }>;
  scanObject(storageKey: string): Promise<"clean"|"quarantined"|"rejected">;
}

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf","image/jpeg","image/png","image/webp",
  "text/plain",
]);

export function validatePrivateEvidenceMetadata(input: PrivateEvidenceUploadRequest): void {
  if (!input.insurerOrganizationId || !input.ownerUserId) throw new Error("EVIDENCE_TENANT_AND_OWNER_REQUIRED");
  if (!input.originalFilename || input.originalFilename.length > 255) throw new Error("INVALID_EVIDENCE_FILENAME");
  if (!ALLOWED_MIME_TYPES.has(input.declaredMimeType.toLowerCase())) throw new Error("EVIDENCE_MIME_TYPE_NOT_ALLOWED");
  if (!Number.isSafeInteger(input.byteSize) || input.byteSize <= 0 || input.byteSize > 20 * 1024 * 1024) {
    throw new Error("EVIDENCE_SIZE_LIMIT_EXCEEDED");
  }
}

/**
 * Safe default adapter. It intentionally cannot issue public or presigned URLs.
 * Replace only with a reviewed private object-storage adapter and malware scanner.
 */
export class DisabledPrivateEvidenceStorage implements PrivateEvidenceStorageAdapter {
  async createUploadIntent(_input: PrivateEvidenceUploadRequest): Promise<PrivateEvidenceUploadIntent> {
    throw new Error("PRIVATE_EVIDENCE_STORAGE_NOT_CONFIGURED");
  }
  async createDownloadIntent(_storageKey: string,_insurerOrganizationId: string,_actorUserId: string): Promise<{url:string;expiresAt:string}> {
    throw new Error("PRIVATE_EVIDENCE_STORAGE_NOT_CONFIGURED");
  }
  async scanObject(_storageKey: string): Promise<"clean"|"quarantined"|"rejected"> {
    throw new Error("MALWARE_SCANNER_NOT_CONFIGURED");
  }
}
