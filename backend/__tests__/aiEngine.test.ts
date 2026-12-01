import { describe, it, expect, vi } from "vitest";
import request from "supertest";

// The Phase 5 legacy AI endpoints (/api/ai/*) were retired in favour of the
// governed, tenant- and consent-scoped /api/ai-intelligence API
// (see src/routes/ai.routes.ts). This suite pins the retirement contract:
// authentication is still enforced first, and authenticated callers receive
// 410 Gone with no data, never an unscoped risk score or alert list.
vi.mock("../db/index.js", async (importOriginal) => {
  const { userModelStub } = await import("./helpers/persistedSessionAuth.js");
  return { ...(await importOriginal<Record<string, unknown>>()), User: userModelStub };
});
vi.mock("../src/models/userSession.model.js", async () => {
  const { userSessionStub } = await import("./helpers/persistedSessionAuth.js");
  return { UserSession: userSessionStub };
});
import { createApp } from "../src/app.js";
import { signSessionToken } from "./helpers/persistedSessionAuth.js";

const app = createApp();
const superAdmin = `Bearer ${signSessionToken({ _id: "ai-legacy-super-admin", role: "super_admin" })}`;

const legacyCalls: Array<[string, "get" | "post"]> = [
  ["/api/ai/risk/650000000000000000000001", "get"],
  ["/api/ai/alerts", "get"],
  ["/api/ai/recommendations", "get"],
  ["/api/ai/alerts/650000000000000000000001/review", "post"],
];

describe("Phase 5 legacy AI endpoints — retirement contract", () => {
  it.each(legacyCalls)("%s requires authentication", async (path, method) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
  });

  it.each(legacyCalls)("%s is retired (410) for authenticated callers and returns no data", async (path, method) => {
    const res = await request(app)[method](path).set("Authorization", superAdmin).send({});
    expect(res.status).toBe(410);
    expect(res.body.errorCode).toBe("LEGACY_AI_ENDPOINT_RETIRED");
    expect(res.body.data).toBeUndefined();
  });
});
