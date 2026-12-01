/**
 * Legacy browser-only webhook simulator retired.
 *
 * This compatibility module intentionally does not create subscriptions or claim
 * deliveries. Webhook management must be provided by the authenticated backend
 * with persisted tenant scope, secret handling, signature verification and durable
 * delivery records.
 */
export type WebhookEventType =
  | "CASE_CREATED"
  | "CASE_UPDATED"
  | "DEVICE_ALERT"
  | "RISK_ALERT"
  | "REPORT_READY"
  | "USER_ACTIVITY";

export interface WebhookSubscription {
  id: string;
  organizationId: string;
  url: string;
  secret: string;
  events: WebhookEventType[];
  status: "ACTIVE" | "PAUSED" | "DISABLED";
  createdAt: string;
}

export interface WebhookDeliveryRecord {
  id: string;
  webhookId: string;
  organizationId: string;
  event: WebhookEventType;
  payload: Record<string, any>;
  statusCode: number;
  attempts: number;
  signature: string;
  status: "SUCCESS" | "FAILED" | "RETRYING";
  createdAt: string;
}

export class WebhookService {
  public static getWebhooks(_organizationId: string): WebhookSubscription[] {
    return [];
  }

  public static createWebhook(
    _organizationId: string,
    _url: string,
    _events: WebhookEventType[]
  ): never {
    throw new Error("WEBHOOK_RUNTIME_NOT_CONFIGURED: use the authenticated backend integration");
  }

  public static deleteWebhook(_id: string): boolean {
    return false;
  }

  public static triggerEvent(
    _organizationId: string,
    _event: WebhookEventType,
    _payload: Record<string, any>
  ): WebhookDeliveryRecord[] {
    return [];
  }

  public static getDeliveries(_organizationId: string): WebhookDeliveryRecord[] {
    return [];
  }
}
