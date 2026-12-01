import express, { Express } from "express";
import compression from "compression";
import { httpLoggerMiddleware } from "./config/logger.js";
import { env } from "./config/environment.js";
import {
  helmetSecurity,
  corsSecurity,
  globalRateLimiter,
  mongoSanitizer,
  suspiciousActivityDetector,
} from "./middleware/security.middleware.js";
import { errorMiddleware, notFoundMiddleware } from "./middleware/error.middleware.js";
import apiRouter from "./routes/index.js";

export function createApp(): Express {
  const app: Express = express();
  // The production Compose topology places one Nginx proxy in front of this
  // service. Trust only the configured number of hops; never trust all proxies.
  app.set("trust proxy", env.TRUST_PROXY_HOPS);

  // 1. Core Security & Parsing Middleware
  app.use(helmetSecurity);
  app.use(corsSecurity);
  // Stripe requires the exact raw request bytes for signature verification.
  app.use("/api/commercial/webhooks/stripe", express.raw({ type: "application/json", limit: "2mb" }));
  app.use(express.json({ limit: "10mb", verify: (req, _res, buffer) => { (req as any).rawBody = Buffer.from(buffer); } }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));
  app.use(compression());
  app.use(mongoSanitizer);
  app.use(suspiciousActivityDetector);

  // 2. Structured Request Logging & Global Rate Limiting
  app.use(httpLoggerMiddleware);
  app.use("/api", globalRateLimiter);

  // 3. API Router
  app.use("/api", apiRouter);

  // 4. Fallback 404 & Global Error Handling Envelopes
  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
