/** Legacy in-memory API key simulator retired. Use a persisted, audited backend API-key service only. */
export interface ApiKeyRecord {
  id: string; organizationId: string; name: string; keyPrefix: string; keyHash: string;
  permissions: string[]; lastUsedAt?: string; expiresAt?: string; createdAt: string;
}
export interface ApiUsageLog {
  id: string; organizationId: string; apiKeyId: string; endpoint: string; method: string;
  statusCode: number; responseTimeMs: number; timestamp: string;
}
export class ApiGatewayService {
  public static getApiKeys(_organizationId: string): ApiKeyRecord[] { return []; }
  public static createApiKey(_organizationId: string, _name: string, _scopes: string[]): never {
    throw new Error("API_KEY_RUNTIME_NOT_CONFIGURED: persisted backend key management is required");
  }
  public static revokeApiKey(_id: string): boolean { return false; }
  public static logApiRequest(_log: Omit<ApiUsageLog, "id" | "timestamp">): never {
    throw new Error("API_USAGE_RUNTIME_NOT_CONFIGURED: authenticated backend telemetry is required");
  }
  public static getUsageAnalytics(_organizationId: string): {
    totalRequests: number; errorCount: number; avgResponseTimeMs: number; logs: ApiUsageLog[];
  } {
    return { totalRequests: 0, errorCount: 0, avgResponseTimeMs: 0, logs: [] };
  }
}
