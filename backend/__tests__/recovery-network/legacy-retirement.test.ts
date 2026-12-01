/**
 * Legacy API retirement: the public community feed, raw-IMEI "recovery network" cases and
 * "network effects" endpoints must not be served by the application, even to authenticated
 * users, and no active module may import the retired code.
 */
import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../db/index.js", async (importOriginal) => {
  const { userModelStub } = await import("../helpers/persistedSessionAuth.js");
  return { ...(await importOriginal<Record<string, unknown>>()), User: userModelStub };
});
vi.mock("../../src/models/userSession.model.js", async () => {
  const { userSessionStub } = await import("../helpers/persistedSessionAuth.js");
  return { UserSession: userSessionStub };
});
// Routing is under test here, not account persistence (covered by recovery.routes.test.ts and
// modular-auth.test.ts against MongoDB): the persisted-account lookup is satisfied so requests
// reach the routers. Session authentication (sid + persisted session) still runs.
vi.mock("../../src/middleware/persistedAccount.middleware.js", () => ({
  requirePersistedAccount: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
import { createApp } from "../../src/app.js";
import { signSessionToken } from "../helpers/persistedSessionAuth.js";

const app = createApp();
const owner = `Bearer ${signSessionToken({ _id: "legacy-retirement-owner", role: "user" })}`;
const admin = `Bearer ${signSessionToken({ _id: "legacy-retirement-admin", role: "super_admin" })}`;

const retired: Array<[string, "get" | "post"]> = [
  ["/api/community/sightings", "get"],
  ["/api/community/sightings", "post"],
  ["/api/community/stats", "get"],
  ["/api/recovery/cases", "post"],
  ["/api/recovery/cases", "get"],
  ["/api/recovery/cases/650000000000000000000001/assign-agent", "post"],
  ["/api/network-effects/crowd/report", "post"],
  ["/api/network-effects/bounties", "post"],
  ["/api/network-effects/drones/dispatch", "post"],
];

describe("legacy recovery surfaces are retired", () => {
  it.each(retired)("%s (%s) is not served to an authenticated owner or administrator", async (url, method) => {
    for (const auth of [owner, admin]) {
      const res = await request(app)[method](url).set("Authorization", auth).send({ imei: "490154203237518", location: "Near the stage", reward: 5000 });
      expect([404, 405]).toContain(res.status);
      expect(JSON.stringify(res.body)).not.toContain("490154203237518");
    }
  });

  it("no active backend module imports the retired code", () => {
    const root = path.resolve(__dirname, "../..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (["node_modules", "legacy", "dist", "__tests__", "tests"].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|js|mjs)$/.test(entry.name)) {
          const text = fs.readFileSync(full, "utf8");
          if (/routes\/(community|networkEffects)(\.js)?["']|services\/networkEffects\/|["']\.\.?\/(\.\.\/)*routes\/recovery(\.js)?["']/.test(text)) offenders.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
    expect(fs.existsSync(path.join(root, "routes/community.ts"))).toBe(false);
    expect(fs.existsSync(path.join(root, "routes/recovery.ts"))).toBe(false);
    expect(fs.existsSync(path.join(root, "services/networkEffects"))).toBe(false);
  });
});
