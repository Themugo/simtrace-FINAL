import crypto from "crypto";

export class StorageService {
  /** Hashes bytes locally; this does not prove authorship or authenticity. */
  public static generateHash(data: Buffer | string): string {
    return crypto.createHash("sha256").update(data).digest("hex");
  }

  /** Storage is deliberately unavailable until a real private provider is configured. */
  public static async uploadFile(_fileName?: string, _fileBuffer?: Buffer, _mimeType?: string, _organizationId?: string): Promise<never> {
    const error = new Error("Private evidence storage is not configured; no file was stored.") as Error & { code: string; statusCode: number };
    error.code = "EVIDENCE_STORAGE_UNAVAILABLE";
    error.statusCode = 503;
    throw error;
  }

  /** A synthetic signed URL must never be presented as a real download capability. */
  public static generateSecureUrl(_storagePath?: string, _expiresInSeconds?: number): never {
    const error = new Error("Private evidence storage is not configured; secure download URLs cannot be issued.") as Error & { code: string; statusCode: number };
    error.code = "EVIDENCE_STORAGE_UNAVAILABLE";
    error.statusCode = 503;
    throw error;
  }

  public static verifyFileHash(fileBuffer: Buffer, expectedHash: string): boolean {
    const computed = this.generateHash(fileBuffer);
    return /^[a-f0-9]{64}$/i.test(expectedHash) && crypto.timingSafeEqual(Buffer.from(computed, "hex"), Buffer.from(expectedHash, "hex"));
  }
}
