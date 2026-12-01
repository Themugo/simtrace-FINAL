const SENSITIVE_QUERY_KEY = /(token|secret|signature|authorization|api[-_]?key|password|credential|code)/i;

/** Remove credentials from request URLs before they reach structured logs. */
export function sanitizeRequestUrl(value: unknown): string {
  const raw = typeof value === "string" ? value : "";
  if (!raw) return "";
  try {
    const url = new URL(raw, "http://simtrace.invalid");
    for (const key of [...url.searchParams.keys()]) {
      if (SENSITIVE_QUERY_KEY.test(key)) url.searchParams.set(key, "[REDACTED]");
    }
    return `${url.pathname}${url.search}`;
  } catch {
    // If parsing fails, do not risk logging an unparsed query string.
    return raw.split("?")[0];
  }
}
