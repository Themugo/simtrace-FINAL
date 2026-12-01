import express, { type Express } from "express";
import helmet from "helmet";
import { createAuthorityRouter } from "./routes/authority.routes.js";

/** Separate authority HTTP composition. Not used by provider startup. */
export function createAuthorityApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "1mb" }));

  // Process liveness is not operational readiness or government approval.
  app.get("/live", (_req, res) => res.status(200).json({ status: "alive", operationalAccessEnabled: false }));
  app.use("/api/authority", createAuthorityRouter());
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  return app;
}
