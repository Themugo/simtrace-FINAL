import { describe, it, expect } from "vitest";
import { ApiGatewayService } from "../services/apiGateway.service";
import { WebhookService } from "../services/webhook.service";
import { IntegrationService } from "../services/integrations.service";

describe("Legacy developer portal compatibility services fail closed", () => {
  it("does not return fabricated API keys or permit in-memory key creation", () => {
    expect(ApiGatewayService.getApiKeys("org-any")).toEqual([]);
    expect(() => ApiGatewayService.createApiKey("org-any", "test", ["cases.read"]))
      .toThrow("API_KEY_RUNTIME_NOT_CONFIGURED");
  });

  it("does not claim API request telemetry without a persisted backend source", () => {
    expect(ApiGatewayService.getUsageAnalytics("org-any")).toEqual({
      totalRequests: 0, errorCount: 0, avgResponseTimeMs: 0, logs: [],
    });
    expect(() => ApiGatewayService.logApiRequest({
      organizationId: "org-any", apiKeyId: "key", endpoint: "/api", method: "GET",
      statusCode: 200, responseTimeMs: 10,
    })).toThrow("API_USAGE_RUNTIME_NOT_CONFIGURED");
  });

  it("does not create fake webhook subscriptions or report simulated deliveries", () => {
    expect(WebhookService.getWebhooks("org-any")).toEqual([]);
    expect(WebhookService.getDeliveries("org-any")).toEqual([]);
    expect(WebhookService.triggerEvent("org-any", "DEVICE_ALERT", {})).toEqual([]);
    expect(() => WebhookService.createWebhook("org-any", "https://example.com/hook", ["DEVICE_ALERT"]))
      .toThrow("WEBHOOK_RUNTIME_NOT_CONFIGURED");
  });

  it("does not claim external integrations, marketplace apps or completed imports", () => {
    expect(IntegrationService.getIntegrations("org-any")).toEqual([]);
    expect(IntegrationService.getMarketplaceApps()).toEqual([]);
    expect(IntegrationService.getImportJobs("org-any")).toEqual([]);
    expect(() => IntegrationService.runBulkImport("org-any", "DEVICE_TELEMETRY", "input.csv", 10))
      .toThrow("DATA_IMPORT_RUNTIME_NOT_CONFIGURED");
  });
});
