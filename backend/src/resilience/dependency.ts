export type DependencyState = "healthy" | "degraded" | "unavailable";
export interface DependencyStatus { name: string; state: DependencyState; latencyMs?: number; detail?: string; }
export function classifyDependency(healthy: boolean, required: boolean): DependencyState { if (healthy) return "healthy"; return required ? "unavailable" : "degraded"; }
