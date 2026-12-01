/**
 * TEST-ONLY API server for browser journey tests of the web enrollment UI.
 *
 * Mounts the REAL enrollment routers with the in-memory harness (MOCKED persistence) and a
 * test authenticator that maps fixed bearer tokens to accounts. It refuses to start when
 * NODE_ENV=production. It is not part of the application build.
 *
 *   npx tsx __tests__/enrollment/browser-journey-server.ts --port 4100 --origin http://127.0.0.1:4173
 */
import express from "express";
import cors from "cors";
import { createHarness } from "./harness.js";

if (process.env.NODE_ENV === "production") throw new Error("browser-journey-server is test-only");
process.env.JWT_SECRET ||= "browser-journey-test-secret-0123456789";
process.env.DEVICE_IDENTIFIER_HMAC_KEY ||= "browser-journey-device-identifier-hmac-key-32+";

const args = process.argv.slice(2);
const port = Number(args[args.indexOf("--port") + 1] || 4100);
const origin = args[args.indexOf("--origin") + 1] || "http://127.0.0.1:4173";

const USERS: Record<string, { id: string; role: string; name: string; email: string }> = {
  "journey-user-token": { id: "65f0c0ffee0000000000a001", role: "user", name: "Journey User", email: "journey@simtrace.test" },
  "journey-admin-token": { id: "65f0c0ffee0000000000a002", role: "super_admin", name: "Journey Admin", email: "admin@simtrace.test" },
};

const h = createHarness({
  authenticate: (req, _res, next) => {
    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const user = USERS[token];
    if (!user) return next(Object.assign(new Error("Authentication token missing"), { name: "UnauthorizedError" }));
    (req as any).user = { id: user.id, role: user.role };
    next();
  },
});
h.now.value = new Date();
const realClock = () => new Date();
(h.deps as any).clock = realClock;

const app = express();
app.use(cors({
  origin, credentials: true,
  allowedHeaders: ["Content-Type", "Authorization", "X-Simtrace-Installation", "X-Simtrace-Key-Id", "X-Simtrace-Timestamp", "X-Simtrace-Nonce", "X-Simtrace-Signature"],
}));
app.get("/api/auth/me", (req, res) => {
  const user = USERS[String(req.headers.authorization || "").replace(/^Bearer\s+/i, "")];
  if (!user) return res.status(401).json({ error: "unauthorized" });
  res.json({ ...user, emailVerified: true });
});
app.use(h.app);
app.listen(port, "127.0.0.1", () => console.log(`browser-journey-server listening on ${port} (MOCKED persistence, test auth)`));
