/**
 * Provider-neutral telecom adapter contract.
 * A provider implementation must not be registered as production-capable until its
 * official API product, contractual entitlement, signature scheme and credentials
 * have been verified and approved. No generic adapter may infer subscriber location
 * or SIM-registration access from a payment API.
 */
export type TelecomCapability = "device.identifier.verify" | "sim.association.verify" | "device.status.query";
export type TelecomEnvironment = "sandbox" | "production";
export interface TelecomRequestContext {
  correlationId: string;
  idempotencyKey: string;
  environment: TelecomEnvironment;
  institutionId: string;
  agreementId: string;
  approvedProduct: string;
}
export interface TelecomProviderResult {
  accepted: boolean;
  providerReference?: string;
  status: "accepted" | "rejected" | "pending" | "unsupported";
  resultCode?: string;
  safeSummary?: Record<string, unknown>;
}
export interface TelecomProviderAdapter {
  readonly providerCode: string;
  readonly supportedCapabilities: readonly TelecomCapability[];
  healthCheck(context: TelecomRequestContext): Promise<{ status: "healthy" | "degraded" | "offline"; checkedAt: Date }>;
  execute(capability: TelecomCapability, payload: Record<string, unknown>, context: TelecomRequestContext): Promise<TelecomProviderResult>;
  verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: Buffer): Promise<{ valid: boolean; eventId?: string; timestamp?: Date }>;
}

/** Explicit fail-closed adapter used until a provider-specific approved implementation exists. */
export class UnconfiguredTelecomAdapter implements TelecomProviderAdapter {
  constructor(readonly providerCode: string, readonly supportedCapabilities: readonly TelecomCapability[] = []) {}
  async healthCheck() { return { status: "offline" as const, checkedAt: new Date() }; }
  async execute() { return { accepted: false, status: "unsupported" as const, resultCode: "provider_adapter_not_configured" }; }
  async verifyWebhook() { return { valid: false }; }
}


const providerAdapters = new Map<string, TelecomProviderAdapter>();
export function registerTelecomProviderAdapter(adapter: TelecomProviderAdapter) {
  if (!adapter.providerCode || !adapter.supportedCapabilities.length) throw new Error("A production telecom adapter must declare its provider code and supported capabilities.");
  providerAdapters.set(adapter.providerCode, adapter);
}
export function getTelecomProviderAdapter(providerCode: string): TelecomProviderAdapter {
  return providerAdapters.get(providerCode) || new UnconfiguredTelecomAdapter(providerCode);
}
