import { env } from "./environment.js";

export const operationalConfig = Object.freeze({
  nodeEnv: env.NODE_ENV,
  port: env.PORT,
  logLevel: env.LOG_LEVEL,
  frontendUrl: env.FRONTEND_URL,
  redisConfigured: Boolean(env.REDIS_URL),
  postgresConfigured: Boolean(env.POSTGRES_URL),
  metricsProtected: Boolean(env.METRICS_TOKEN),
  demoMode: env.DEMO_MODE,
  queueConcurrency: Number(process.env.QUEUE_CONCURRENCY || 5),
  requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS || 30000),
});

export function getOperationalConfigSummary() {
  return { ...operationalConfig };
}
