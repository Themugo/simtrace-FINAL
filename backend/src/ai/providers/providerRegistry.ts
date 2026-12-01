export interface AIProviderRequest {
  capability: string;
  purpose: string;
  dataClassification: "public" | "internal" | "sensitive" | "restricted";
  structuredFacts: Array<{ sourceRef: string; text: string; truthState: string }>;
}

export interface AIProviderResponse {
  provider: string;
  model: string;
  output: unknown;
}

export interface AIProviderAdapter {
  readonly id: string;
  readonly external: boolean;
  execute(request: AIProviderRequest): Promise<AIProviderResponse>;
}

/**
 * Provider registry deliberately exposes only the local deterministic engine in this release.
 * External adapters must be added behind privacy approval, provider allowlisting, and a reviewed
 * data-category policy. There is no fallback that silently sends data to an external vendor.
 */
export class AIProviderRegistry {
  static status() {
    return {
      activeProvider: "SIMTRACE_RULE_ENGINE",
      externalProvidersEnabled: false,
      externalDataTransferAllowed: false,
      reason: "No provider-specific data-processing approval, credentials or external adapter certification is configured.",
    };
  }

  static assertExternalProcessingAllowed(_request: AIProviderRequest): never {
    throw new Error("External AI processing is disabled until provider governance and data-processing approval are configured.");
  }
}
