import { createHash, createHmac } from "node:crypto";
import { AppError } from "../utils/AppError.js";

export interface EvidenceUploadIntent {
  provider: string; objectKey: string; uploadUrl: string; expiresAt: Date; requiredHeaders?: Record<string, string>;
}
export interface EvidenceStorageProvider {
  readonly name: string;
  createPrivateUpload(input: { deviceId?: string; ownerId?: string; namespace?: string; evidenceId: string; mimeType: string; sizeBytes: number }): Promise<EvidenceUploadIntent>;
  createPrivateDownload(input: { objectKey: string; expiresInSeconds: number }): Promise<{ downloadUrl: string; expiresAt: Date }>;
  createPrivateDocumentUpload(input: { ownerId: string; namespace: string; objectId: string; mimeType: string; sizeBytes: number }): Promise<EvidenceUploadIntent>;
  verifyPrivateObject(input: { objectKey: string; expectedSha256: string; expectedSizeBytes: number; expectedMimeType?: string }): Promise<{ sha256: string; sizeBytes: number }>;
  getPrivateObjectStream(input: { objectKey: string }): Promise<AsyncIterable<Uint8Array>>;
  deletePrivateObject(objectKey: string): Promise<void>;
  healthCheck(): Promise<{ configured: boolean; operational: boolean; provider: string; reason?: string }>;
}

const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
function hmac(key: Buffer | string, value: string, encoding: "hex"): string;
function hmac(key: Buffer | string, value: string, encoding?: undefined): Buffer;
function hmac(key: Buffer | string, value: string, encoding?: "hex"): Buffer | string {
  const h = createHmac("sha256", key).update(value);
  return encoding ? h.digest(encoding) : h.digest();
}
const awsEncode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Minimal AWS Signature V4 S3 REST adapter; compatible with AWS S3 and path-style S3 endpoints. */
class S3PrivateEvidenceStorage implements EvidenceStorageProvider {
  readonly name = "s3-compatible";
  private readonly endpoint = process.env.EVIDENCE_S3_ENDPOINT?.replace(/\/$/, "") || "https://s3.amazonaws.com";
  private readonly region = process.env.EVIDENCE_S3_REGION || "us-east-1";
  private readonly bucket = process.env.EVIDENCE_S3_BUCKET || "";
  private readonly accessKey = process.env.EVIDENCE_S3_ACCESS_KEY_ID || "";
  private readonly secretKey = process.env.EVIDENCE_S3_SECRET_ACCESS_KEY || "";
  private readonly sessionToken = process.env.EVIDENCE_S3_SESSION_TOKEN || "";
  private readonly forcePathStyle = process.env.EVIDENCE_S3_FORCE_PATH_STYLE !== "false";
  private get configured() { return Boolean(this.bucket && this.accessKey && this.secretKey); }

  private fail(message: string, code: string): never { throw new AppError(message, 503, code); }
  private assertConfigured() { if (!this.configured) this.fail("Private S3-compatible evidence storage is not configured.", "EVIDENCE_STORAGE_UNAVAILABLE"); }
  private objectUrl(key: string): URL {
    if (!key || key.startsWith("/") || key.split("/").some(part => part === "..")) throw new AppError("Invalid evidence object key.", 400, "INVALID_EVIDENCE_OBJECT_KEY");
    const base = new URL(this.endpoint);
    const encodedKey = key.split("/").map(awsEncode).join("/");
    if (this.forcePathStyle) base.pathname = `${base.pathname.replace(/\/$/, "")}/${awsEncode(this.bucket)}/${encodedKey}`;
    else { base.hostname = `${this.bucket}.${base.hostname}`; base.pathname = `${base.pathname.replace(/\/$/, "")}/${encodedKey}`; }
    return base;
  }
  private signingKey(date: string): Buffer {
    const kDate = hmac(`AWS4${this.secretKey}`, date) as Buffer;
    const kRegion = hmac(kDate, this.region) as Buffer;
    const kService = hmac(kRegion, "s3") as Buffer;
    return hmac(kService, "aws4_request") as Buffer;
  }
  private async signedRequest(method: string, key: string, body?: Uint8Array): Promise<Response> {
    this.assertConfigured();
    const url = this.objectUrl(key);
    const now = new Date(); const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ""); const date = amzDate.slice(0, 8);
    const payloadHash = body ? sha256(Buffer.from(body)) : sha256("");
    const headers: Record<string, string> = { host: url.host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
    if (this.sessionToken) headers["x-amz-security-token"] = this.sessionToken;
    const names = Object.keys(headers).sort(); const canonicalHeaders = names.map(n => `${n}:${headers[n].trim()}\n`).join("");
    const canonical = [method, url.pathname, url.searchParams.toString(), canonicalHeaders, names.join(";"), payloadHash].join("\n");
    const scope = `${date}/${this.region}/s3/aws4_request`;
    const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha256(canonical)}`;
    const signature = hmac(this.signingKey(date), stringToSign, "hex");
    const authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`;
    const requestHeaders: Record<string, string> = { "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate, Authorization: authorization };
    if (this.sessionToken) requestHeaders["x-amz-security-token"] = this.sessionToken;
    return fetch(url, { method, headers: requestHeaders, body: body ? Buffer.from(body) : undefined });
  }
  private presign(method: "PUT" | "GET", key: string, expires: number, contentType?: string): string {
    this.assertConfigured();
    const url = this.objectUrl(key); const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ""); const date = amzDate.slice(0, 8);
    const scope = `${date}/${this.region}/s3/aws4_request`;
    const params: Record<string, string> = { "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${this.accessKey}/${scope}`, "X-Amz-Date": amzDate, "X-Amz-Expires": String(Math.min(Math.max(expires, 1), 900)), "X-Amz-SignedHeaders": contentType ? "content-type;host" : "host" };
    if (this.sessionToken) params["X-Amz-Security-Token"] = this.sessionToken;
    const canonicalQuery = Object.keys(params).sort().map(k => `${awsEncode(k)}=${awsEncode(params[k])}`).join("&");
    const canonicalHeaders = contentType ? `content-type:${contentType.trim()}\nhost:${url.host}\n` : `host:${url.host}\n`;
    const signedHeaders = contentType ? "content-type;host" : "host";
    const canonical = [method, url.pathname, canonicalQuery, canonicalHeaders, signedHeaders, "UNSIGNED-PAYLOAD"].join("\n");
    const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha256(canonical)}`;
    params["X-Amz-Signature"] = hmac(this.signingKey(date), stringToSign, "hex");
    url.search = Object.keys(params).sort().map(k => `${awsEncode(k)}=${awsEncode(params[k])}`).join("&");
    return url.toString();
  }
  async createPrivateUpload(input: { deviceId?: string; ownerId?: string; namespace?: string; evidenceId: string; mimeType: string; sizeBytes: number }): Promise<EvidenceUploadIntent> {
    this.assertConfigured();
    if (input.sizeBytes < 1 || input.sizeBytes > 10 * 1024 * 1024) throw AppError.badRequest("Evidence file exceeds the permitted size.");
    const ownerId = input.ownerId || input.deviceId;
    if (!ownerId) throw AppError.badRequest("Evidence upload owner is required.");
    const key = input.namespace
      ? `quarantine/${awsEncode(input.namespace)}/${awsEncode(ownerId)}/${input.evidenceId}/${sha256(`${input.evidenceId}:${ownerId}:${input.namespace}`).slice(0, 16)}`
      : `quarantine/${ownerId}/${input.evidenceId}/${sha256(`${input.evidenceId}:${ownerId}`).slice(0, 16)}`;
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    return { provider: this.name, objectKey: key, uploadUrl: this.presign("PUT", key, 300, input.mimeType), expiresAt, requiredHeaders: { "Content-Type": input.mimeType } };
  }
  async createPrivateDownload(input: { objectKey: string; expiresInSeconds: number }) {
    const expiresInSeconds = Math.min(Math.max(input.expiresInSeconds, 1), 60);
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
    return { downloadUrl: this.presign("GET", input.objectKey, expiresInSeconds), expiresAt };
  }
  async createPrivateDocumentUpload(input: { ownerId: string; namespace: string; objectId: string; mimeType: string; sizeBytes: number }): Promise<EvidenceUploadIntent> {
    this.assertConfigured();
    if (input.sizeBytes < 1 || input.sizeBytes > 10 * 1024 * 1024) throw AppError.badRequest("Commercial PDF exceeds the permitted document size.");
    const safe = (value: string) => value.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    const key = `private/${safe(input.namespace)}/${safe(input.ownerId)}/${safe(input.objectId)}/${sha256(`${input.ownerId}:${input.objectId}:${input.sizeBytes}`).slice(0, 20)}.pdf`;
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    return { provider: this.name, objectKey: key, uploadUrl: this.presign("PUT", key, 300, input.mimeType), expiresAt, requiredHeaders: { "Content-Type": input.mimeType } };
  }
  async getPrivateObjectStream(input: { objectKey: string }): Promise<AsyncIterable<Uint8Array>> {
    const response = await this.signedRequest("GET", input.objectKey);
    if (!response.ok || !response.body) this.fail(`Private evidence object retrieval failed (${response.status}).`, "EVIDENCE_OBJECT_READ_FAILED");
    return response.body as unknown as AsyncIterable<Uint8Array>;
  }
  async verifyPrivateObject(input: { objectKey: string; expectedSha256: string; expectedSizeBytes: number; expectedMimeType?: string }) {
    const response = await this.signedRequest("GET", input.objectKey);
    if (!response.ok || !response.body) this.fail(`Private evidence object verification failed (${response.status}).`, "EVIDENCE_OBJECT_VERIFY_FAILED");
    const reportedLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(reportedLength) && reportedLength !== input.expectedSizeBytes) throw new AppError("Stored evidence object size does not match the upload declaration.", 422, "EVIDENCE_SIZE_MISMATCH");
    if (input.expectedSizeBytes > 10 * 1024 * 1024) throw new AppError("Evidence exceeds the maximum permitted file size.", 413, "EVIDENCE_TOO_LARGE");
    const digest = createHash("sha256"); let sizeBytes = 0; const prefix: number[] = [];
    for await (const chunk of response.body as any as AsyncIterable<Uint8Array>) {
      sizeBytes += chunk.byteLength; digest.update(chunk);
      if (prefix.length < 16) prefix.push(...Array.from(chunk.slice(0, 16 - prefix.length)));
      if (sizeBytes > input.expectedSizeBytes) break;
    }
    const actual = digest.digest("hex");
    if (sizeBytes !== input.expectedSizeBytes || actual !== input.expectedSha256.toLowerCase()) throw new AppError("Stored evidence object does not match its recorded size and SHA-256.", 422, "EVIDENCE_INTEGRITY_FAILED");
    if (input.expectedMimeType) {
      const b = Buffer.from(prefix); const detected = b.subarray(0, 5).toString("ascii") === "%PDF-" ? "application/pdf"
        : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "image/jpeg"
        : b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? "image/png"
        : b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP" ? "image/webp" : "unknown";
      if (detected !== input.expectedMimeType) throw new AppError("Evidence file content does not match the declared file type.", 422, "EVIDENCE_MIME_MISMATCH");
    }
    return { sha256: actual, sizeBytes };
  }
  async deletePrivateObject(key: string): Promise<void> {
    const response = await this.signedRequest("DELETE", key);
    if (!response.ok && response.status !== 404) this.fail(`Private evidence deletion failed (${response.status}).`, "EVIDENCE_OBJECT_DELETE_FAILED");
  }
  async healthCheck() {
    if (!this.configured) return { configured: false, operational: false, provider: this.name, reason: "Required S3 configuration is missing." };
    const probeKey = `health/probe-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    try {
      const probe = Buffer.from("simtrace-storage-health");
      const put = await this.signedRequest("PUT", probeKey, probe);
      if (!put.ok) return { configured: true, operational: false, provider: this.name, reason: `S3 write permission check failed (${put.status}).` };
      const get = await this.signedRequest("GET", probeKey);
      const readOk = get.ok && Boolean(get.body) && Buffer.compare(Buffer.from(await get.arrayBuffer()), probe) === 0;
      const del = await this.signedRequest("DELETE", probeKey);
      if (!readOk) return { configured: true, operational: false, provider: this.name, reason: `S3 read permission check failed (${get.status}).` };
      if (!del.ok && del.status !== 404) return { configured: true, operational: false, provider: this.name, reason: `S3 delete permission check failed (${del.status}).` };
      return { configured: true, operational: true, provider: this.name };
    } catch { return { configured: true, operational: false, provider: this.name, reason: "S3 authenticated write/delete health check failed." }; }
  }
}

class UnconfiguredEvidenceStorage implements EvidenceStorageProvider {
  readonly name = "unconfigured";
  async createPrivateUpload(): Promise<EvidenceUploadIntent> { throw new AppError("Private evidence storage is not configured. Contact the SIMTRACE administrator.", 503, "EVIDENCE_STORAGE_UNAVAILABLE"); }
  async createPrivateDownload(): Promise<{ downloadUrl: string; expiresAt: Date }> { throw new AppError("Private evidence storage is not configured.", 503, "EVIDENCE_STORAGE_UNAVAILABLE"); }
  async createPrivateDocumentUpload(): Promise<EvidenceUploadIntent> { throw new AppError("Private commercial document storage is not configured.", 503, "COMMERCIAL_DOCUMENT_STORAGE_UNAVAILABLE"); }
  async verifyPrivateObject(): Promise<{ sha256: string; sizeBytes: number }> { throw new AppError("Private evidence storage is not configured.", 503, "EVIDENCE_STORAGE_UNAVAILABLE"); }
  async getPrivateObjectStream(): Promise<AsyncIterable<Uint8Array>> { throw new AppError("Private evidence storage is not configured.", 503, "EVIDENCE_STORAGE_UNAVAILABLE"); }
  async deletePrivateObject(): Promise<void> { throw new AppError("Private evidence storage is not configured.", 503, "EVIDENCE_STORAGE_UNAVAILABLE"); }
  async healthCheck() { return { configured: false, operational: false, provider: this.name, reason: "Provider not configured." }; }
}

const hasS3Config = Boolean(process.env.EVIDENCE_S3_BUCKET && process.env.EVIDENCE_S3_ACCESS_KEY_ID && process.env.EVIDENCE_S3_SECRET_ACCESS_KEY);
export const evidenceStorage: EvidenceStorageProvider = hasS3Config ? new S3PrivateEvidenceStorage() : new UnconfiguredEvidenceStorage();
