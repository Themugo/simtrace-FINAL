/** Legacy in-memory external-integration and import simulator retired. */
export interface ExternalIntegration {
  id: string; organizationId: string; name: string;
  category: "TELECOM" | "SECURITY_SIEM" | "GOVERNMENT_DB" | "CRM" | "ANALYTICS";
  provider: string; status: "CONNECTED" | "DISCONNECTED" | "ERROR"; lastSyncAt?: string; config: Record<string, any>;
}
export interface AppDirectoryListing {
  id: string; name: string; developer: string;
  category: "Security" | "Analytics" | "Telecom" | "Compliance" | "Automation";
  description: string; installed: boolean; iconName: string;
}
export interface BulkDataImportJob {
  id: string; organizationId: string; type: "DEVICE_TELEMETRY" | "CASE_EVIDENCE" | "SUBSCRIBER_PROFILES";
  fileName: string; recordsProcessed: number; duplicateCount: number; errorCount: number;
  status: "PROCESSING" | "COMPLETED" | "FAILED"; createdAt: string;
}
export class IntegrationService {
  public static getIntegrations(_organizationId: string): ExternalIntegration[] { return []; }
  public static getMarketplaceApps(): AppDirectoryListing[] { return []; }
  public static getImportJobs(_organizationId: string): BulkDataImportJob[] { return []; }
  public static runBulkImport(
    _organizationId: string, _type: BulkDataImportJob["type"], _fileName: string, _rawRecordsCount: number
  ): never {
    throw new Error("DATA_IMPORT_RUNTIME_NOT_CONFIGURED: use an authenticated, validated backend import workflow");
  }
}
