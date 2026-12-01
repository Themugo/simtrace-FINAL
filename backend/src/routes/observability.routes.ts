import { Router, Request, Response } from "express";
import crypto from "node:crypto";
import { env } from "../config/environment.js";
import { metricsText } from "../observability/metrics.js";

const router = Router();

function authorized(req: Request): boolean {
  if (env.NODE_ENV !== "production" && !env.METRICS_TOKEN) return true;
  if (!env.METRICS_TOKEN) return false;
  const supplied = req.header("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const expected = Buffer.from(env.METRICS_TOKEN);
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

router.get("/metrics", async (req: Request, res: Response) => {
  if (!authorized(req)) {
    res.status(404).end();
    return;
  }
  res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
  res.send(await metricsText());
});

export default router;
