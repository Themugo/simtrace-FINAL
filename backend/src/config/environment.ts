
import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const rawEnvironmentSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).optional(),

  DATABASE_URL: z.string().trim().min(1).optional(),
  MONGO_URI: z.string().trim().min(1).optional(),
  POSTGRES_URL: z.string().trim().min(1).optional(),

  JWT_SECRET: z.string().trim().min(1).optional(),
  JWT_EXPIRATION: z.string().trim().min(1).default("7d"),

  DEVICE_IDENTIFIER_HMAC_KEY: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().trim().min(32).optional()
  ),

  FRONTEND_URL: z.string().trim().url().optional(),
  ALLOWED_ORIGINS: z.string().optional(),

  REDIS_URL: z.string().trim().min(1).default("redis://localhost:6379"),

  EMAIL_PROVIDER: z.string().default("sendgrid"),
  SMS_PROVIDER: z.string().default("africastalking"),

  LOG_LEVEL: z.enum([
    "fatal",
    "error",
    "warn",
    "info",
    "debug",
    "trace"
  ]).default("info"),

  METRICS_TOKEN: z.string().trim().min(1).optional(),
  DEMO_MODE: z.enum(["true", "false"]).default("false").transform(
    (value) => value === "true"
  ),

  SUPABASE_URL: z.string().trim().url().optional(),
  SUPABASE_ANON_KEY: z.string().trim().min(1).optional(),

  EVIDENCE_S3_ENDPOINT: z.string().url().optional(),
  EVIDENCE_S3_REGION: z.string().trim().min(1).optional(),
  EVIDENCE_S3_BUCKET: z.string().trim().min(1).optional(),
  EVIDENCE_S3_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
  EVIDENCE_S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  EVIDENCE_S3_SESSION_TOKEN: z.string().optional(),
  EVIDENCE_S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("true"),

  EVIDENCE_SCANNER_PROVIDER: z.enum(["disabled", "clamav"]).default("disabled"),
  EVIDENCE_CLAMAV_HOST: z.string().trim().min(1).default("127.0.0.1"),
  EVIDENCE_CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  EVIDENCE_CLAMAV_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(120000),
});

export interface Environment {
  NODE_ENV: "development" | "production" | "test";
  PORT: number;
  TRUST_PROXY_HOPS: number;

  DATABASE_URL: string;
  MONGO_URI: string;
  POSTGRES_URL?: string;

  JWT_SECRET: string;
  JWT_EXPIRATION: string;
  DEVICE_IDENTIFIER_HMAC_KEY?: string;

  FRONTEND_URL: string;
  ALLOWED_ORIGINS: string[];

  REDIS_URL: string;

  EMAIL_PROVIDER: string;
  SMS_PROVIDER: string;

  LOG_LEVEL: "fatal" | "error" | "warn" | "info" | "debug" | "trace";

  METRICS_TOKEN?: string;
  DEMO_MODE: boolean;

  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;

  EVIDENCE_S3_ENDPOINT?: string;
  EVIDENCE_S3_REGION?: string;
  EVIDENCE_S3_BUCKET?: string;
  EVIDENCE_S3_ACCESS_KEY_ID?: string;
  EVIDENCE_S3_SECRET_ACCESS_KEY?: string;
  EVIDENCE_S3_SESSION_TOKEN?: string;
  EVIDENCE_S3_FORCE_PATH_STYLE: boolean;

  EVIDENCE_SCANNER_PROVIDER: "disabled" | "clamav";
  EVIDENCE_CLAMAV_HOST: string;
  EVIDENCE_CLAMAV_PORT: number;
  EVIDENCE_CLAMAV_TIMEOUT_MS: number;
}

export function validateEnvironment(
  source: NodeJS.ProcessEnv = process.env
): Environment {
  const result = rawEnvironmentSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues.map(
      ({ path, message }) => `${path.join(".")}: ${message}`
    );

    throw new Error(
      `Invalid environment configuration: ${issues.join("; ")}`
    );
  }

  const raw = result.data;
  const isProduction = raw.NODE_ENV === "production";

  if (isProduction && !raw.POSTGRES_URL) {
    throw new Error("Production requires POSTGRES_URL for the canonical commercial and financial ledgers.");
  }
  if (isProduction && raw.POSTGRES_URL) {
    let postgresUrl: URL;
    try { postgresUrl = new URL(raw.POSTGRES_URL); }
    catch { throw new Error("POSTGRES_URL must be a valid PostgreSQL connection URL."); }
    if (!["postgres:", "postgresql:"].includes(postgresUrl.protocol)) {
      throw new Error("POSTGRES_URL must use the postgres or postgresql protocol.");
    }
    if (!/(?:[?&])sslmode=(?:require|verify-ca|verify-full)(?:&|$)/i.test(raw.POSTGRES_URL)) {
      throw new Error("Production POSTGRES_URL must explicitly require TLS using sslmode=require, verify-ca or verify-full.");
    }
  }

  const s3Values = [
    raw.EVIDENCE_S3_ENDPOINT,
    raw.EVIDENCE_S3_REGION,
    raw.EVIDENCE_S3_BUCKET,
    raw.EVIDENCE_S3_ACCESS_KEY_ID,
    raw.EVIDENCE_S3_SECRET_ACCESS_KEY
  ];

  if (
    s3Values.some(Boolean) &&
    ![
      raw.EVIDENCE_S3_BUCKET,
      raw.EVIDENCE_S3_ACCESS_KEY_ID,
      raw.EVIDENCE_S3_SECRET_ACCESS_KEY
    ].every(Boolean)
  ) {
    throw new Error(
      "Phase 7 S3 storage configuration is partial. Configure bucket, access key and secret together, or leave S3 unconfigured."
    );
  }

  if (
    isProduction &&
    raw.EVIDENCE_S3_ENDPOINT &&
    new URL(raw.EVIDENCE_S3_ENDPOINT).protocol !== "https:"
  ) {
    throw new Error(
      "Production evidence storage endpoints must use HTTPS."
    );
  }

  if (isProduction && raw.EVIDENCE_SCANNER_PROVIDER === "disabled") {
    // Production may boot without the optional evidence subsystem,
    // but evidence operations remain fail-closed.
  }

  if (
    raw.DATABASE_URL &&
    raw.MONGO_URI &&
    raw.DATABASE_URL !== raw.MONGO_URI
  ) {
    throw new Error(
      "DATABASE_URL and MONGO_URI are both set but differ. Configure one MongoDB URI consistently."
    );
  }

  const databaseUrl =
    raw.DATABASE_URL ??
    raw.MONGO_URI ??
    (isProduction
      ? undefined
      : "mongodb://localhost:27017/simtrace");

  if (!databaseUrl) {
    throw new Error(
      "Production requires DATABASE_URL or MONGO_URI pointing to MongoDB."
    );
  }

  if (!/^mongodb(?:\+srv)?:\/\//i.test(databaseUrl)) {
    throw new Error(
      "DATABASE_URL/MONGO_URI must be a MongoDB connection URI; the active data layer uses Mongoose."
    );
  }

  const jwtSecret =
    raw.JWT_SECRET ??
    (isProduction
      ? undefined
      : "simtrace-local-development-only-secret");

  if (!jwtSecret || (isProduction && jwtSecret.length < 32)) {
    throw new Error(
      "Production requires JWT_SECRET with at least 32 characters. No production fallback is permitted."
    );
  }

  const frontendUrl =
    raw.FRONTEND_URL ??
    (isProduction ? undefined : "http://localhost:3000");

  const configuredOrigins = (raw.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const originCandidates = [
    ...(frontendUrl ? [frontendUrl] : []),
    ...configuredOrigins,
    ...(!isProduction
      ? [
          "http://localhost:3000",
          "http://127.0.0.1:3000",
          "http://localhost:5173",
          "http://127.0.0.1:5173"
        ]
      : [])
  ];

  const allowedOrigins = Array.from(
    new Set(
      originCandidates.map((candidate) => {
        let parsed: URL;

        try {
          parsed = new URL(candidate);
        } catch {
          throw new Error(`Invalid CORS origin: ${candidate}`);
        }

        if (
          parsed.protocol !== "http:" &&
          parsed.protocol !== "https:"
        ) {
          throw new Error(
            `CORS origin must use HTTP or HTTPS: ${candidate}`
          );
        }

        return parsed.origin;
      })
    )
  );

  if (isProduction && allowedOrigins.length === 0) {
    throw new Error(
      "Production requires FRONTEND_URL or ALLOWED_ORIGINS for browser access."
    );
  }

  return {
    NODE_ENV: raw.NODE_ENV,
    PORT: raw.PORT,
    TRUST_PROXY_HOPS: raw.TRUST_PROXY_HOPS ?? (isProduction ? 1 : 0),

    DATABASE_URL: databaseUrl,
    MONGO_URI: databaseUrl,
    POSTGRES_URL: raw.POSTGRES_URL,

    JWT_SECRET: jwtSecret,
    JWT_EXPIRATION: raw.JWT_EXPIRATION,
    DEVICE_IDENTIFIER_HMAC_KEY: raw.DEVICE_IDENTIFIER_HMAC_KEY,

    FRONTEND_URL: frontendUrl ?? "",
    ALLOWED_ORIGINS: allowedOrigins,

    REDIS_URL: raw.REDIS_URL,

    EMAIL_PROVIDER: raw.EMAIL_PROVIDER,
    SMS_PROVIDER: raw.SMS_PROVIDER,

    LOG_LEVEL: raw.LOG_LEVEL,

    METRICS_TOKEN: raw.METRICS_TOKEN,
    DEMO_MODE: raw.DEMO_MODE,

    SUPABASE_URL: raw.SUPABASE_URL,
    SUPABASE_ANON_KEY: raw.SUPABASE_ANON_KEY,

    EVIDENCE_S3_ENDPOINT: raw.EVIDENCE_S3_ENDPOINT,
    EVIDENCE_S3_REGION: raw.EVIDENCE_S3_REGION,
    EVIDENCE_S3_BUCKET: raw.EVIDENCE_S3_BUCKET,
    EVIDENCE_S3_ACCESS_KEY_ID: raw.EVIDENCE_S3_ACCESS_KEY_ID,
    EVIDENCE_S3_SECRET_ACCESS_KEY: raw.EVIDENCE_S3_SECRET_ACCESS_KEY,
    EVIDENCE_S3_SESSION_TOKEN: raw.EVIDENCE_S3_SESSION_TOKEN,
    EVIDENCE_S3_FORCE_PATH_STYLE:
      raw.EVIDENCE_S3_FORCE_PATH_STYLE === "true",

    EVIDENCE_SCANNER_PROVIDER: raw.EVIDENCE_SCANNER_PROVIDER,
    EVIDENCE_CLAMAV_HOST: raw.EVIDENCE_CLAMAV_HOST,
    EVIDENCE_CLAMAV_PORT: raw.EVIDENCE_CLAMAV_PORT,
    EVIDENCE_CLAMAV_TIMEOUT_MS: raw.EVIDENCE_CLAMAV_TIMEOUT_MS
  };
}

export const env = validateEnvironment();
