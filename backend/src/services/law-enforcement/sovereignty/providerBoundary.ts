const ALLOWED_ATTRIBUTE_KEYS = new Set(["cpuPercent", "memoryMb", "requestCount", "errorCount", "latencyMs", "queueDepth", "uptimeSeconds", "httpStatusClass"]);

export type ProviderTelemetryEvent = {
  eventId: string;
  eventType: "deployment" | "availability" | "latency" | "resource" | "technical_error";
  occurredAt: string;
  deploymentId: string;
  softwareVersion: string;
  correlationId?: string;
  attributes?: Record<string, string | number | boolean>;
};

/**
 * Constructs an allowlisted, content-free provider event.
 * It deliberately does not accept arbitrary request objects or record payloads.
 */
export function createProviderTelemetryEvent(input: ProviderTelemetryEvent): ProviderTelemetryEvent {
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(input.eventId)) throw new Error("Invalid telemetry event ID.");
  if (!/^[A-Za-z0-9._+-]{1,80}$/.test(input.deploymentId)) throw new Error("Invalid deployment identifier.");
  if (!/^[A-Za-z0-9._+-]{1,80}$/.test(input.softwareVersion)) throw new Error("Invalid software version.");
  if (!Number.isFinite(Date.parse(input.occurredAt))) throw new Error("Invalid telemetry timestamp.");
  if (input.correlationId && !/^[A-Fa-f0-9-]{16,64}$/.test(input.correlationId)) {
    throw new Error("Correlation ID must be random and non-semantic.");
  }
  for (const [key, value] of Object.entries(input.attributes ?? {})) {
    if (!ALLOWED_ATTRIBUTE_KEYS.has(key)) throw new Error(`Telemetry attribute is not allowlisted: ${key}`);
    if (typeof value === "number" && (!Number.isFinite(value) || Math.abs(value) > 1_000_000_000)) {
      throw new Error(`Invalid numeric telemetry value: ${key}`);
    }
    if (typeof value === "string" && value.length > 40) throw new Error(`Telemetry value is too long: ${key}`);
  }
  return {
    eventId: input.eventId,
    eventType: input.eventType,
    occurredAt: new Date(input.occurredAt).toISOString(),
    deploymentId: input.deploymentId,
    softwareVersion: input.softwareVersion,
    ...(input.correlationId ? { correlationId: input.correlationId } : {}),
    ...(input.attributes ? { attributes: { ...input.attributes } } : {}),
  };
}

/** Provider plane must never be given institutional connection material. */
export function assertProviderEnvironmentIsolated(env: NodeJS.ProcessEnv = process.env): void {
  const forbidden = [
    "AUTHORITY_MONGO_URI",
    "AUTHORITY_KMS_ENDPOINT",
    "AUTHORITY_KMS_CREDENTIAL",
    "AUTHORITY_EVIDENCE_BUCKET",
    "AUTHORITY_EVIDENCE_ACCESS_KEY",
    "AUTHORITY_EVIDENCE_SECRET_KEY",
    "AUTHORITY_BACKUP_URI",
  ];
  const present = new Set(forbidden.filter((key) => Boolean(env[key])));
  for (const key of Object.keys(env)) {
    if (key.startsWith("AUTHORITY_") && Boolean(env[key])) present.add(key);
  }
  if (present.size) throw new Error(`Provider runtime contains authority-only configuration: ${[...present].join(", ")}`);
}


/**
 * Stage 1 deployment guard. The current application still registers institutional
 * models on the default Mongoose connection and mounts non-institutional routes.
 * Therefore an authority role is intentionally refused until the complete
 * repository and route composition cutover is implemented and certified.
 */
export function assertRuntimePlaneSafety(env: NodeJS.ProcessEnv = process.env): "provider" | "legacy" {
  const plane = env.SIMTRACE_RUNTIME_PLANE ?? "provider";
  if (plane === "authority") {
    throw new Error(
      "Authority runtime is not yet eligible for startup: institutional model repositories and route composition have not completed the authority data-plane cutover."
    );
  }
  if (plane !== "provider" && plane !== "legacy") {
    throw new Error("SIMTRACE_RUNTIME_PLANE must be provider, legacy or authority.");
  }
  if (plane === "provider") assertProviderEnvironmentIsolated(env);
  return plane;
}
