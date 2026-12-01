import { Counter, Histogram, Registry, collectDefaultMetrics } from "prom-client";
import type { NextFunction, Request, Response } from "express";

export const metricsRegistry = new Registry();
collectDefaultMetrics({ register: metricsRegistry, prefix: "simtrace_" });

const httpRequests = new Counter({
  name: "simtrace_http_requests_total",
  help: "Total HTTP requests handled by the SimTrace API",
  labelNames: ["method", "route", "status"],
  registers: [metricsRegistry],
});

const httpDuration = new Histogram({
  name: "simtrace_http_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route", "status"],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10],
  registers: [metricsRegistry],
});

function routeLabel(req: Request): string {
  return req.route?.path ? String(req.route.path) : req.path || "unknown";
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.path === "/metrics") {
    next();
    return;
  }

  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const seconds = Number(process.hrtime.bigint() - started) / 1e9;
    const route = routeLabel(req);
    const status = String(res.statusCode);
    httpRequests.inc({ method: req.method, route, status });
    httpDuration.observe({ method: req.method, route, status }, seconds);
  });
  next();
}

export async function metricsText(): Promise<string> {
  return metricsRegistry.metrics();
}
