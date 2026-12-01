export interface AuthorityObjectStorage {
  createPrivateUpload(input: {
    objectKey: string; contentType: string; maxBytes: number; expiresInSeconds: number;
  }): Promise<{ uploadUrl: string; expiresAt: Date }>;
  createPrivateDownload(input: {
    objectKey: string; expiresInSeconds: number;
  }): Promise<{ downloadUrl: string; expiresAt: Date }>;
  headObject(input: { objectKey: string }): Promise<{ sizeBytes: number; sha256?: string }>;
  deleteObject(input: { objectKey: string; retentionOverrideApproved: boolean }): Promise<void>;
}

/**
 * Deliberately no S3 implementation with provider credentials is supplied.
 * The authority deployment injects its own SDK adapter and credentials.
 */
export function requireAuthorityStorage(storage?: AuthorityObjectStorage): AuthorityObjectStorage {
  if (!storage) throw new Error("Authority-controlled evidence storage is not configured.");
  return storage;
}

export function validateAuthorityObjectKey(key: string): string {
  if (!/^[a-zA-Z0-9/_-]{1,500}$/.test(key) || key.startsWith("/") || key.includes("..")) {
    throw new Error("Invalid authority object key.");
  }
  return key;
}
