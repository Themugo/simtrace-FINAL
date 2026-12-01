import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const source = (relative: string) => fs.readFileSync(path.resolve(process.cwd(), "src", relative), "utf8");

describe("provider and authority runtime isolation", () => {
  it("does not mount the legacy Law Enforcement router in the provider API", () => {
    const providerRoutes = source("routes/index.ts");
    expect(providerRoutes).not.toContain("law-enforcement.routes");
    expect(providerRoutes).not.toMatch(/apiRouter\.use\([^\n]*law-enforcement/i);
  });

  it("keeps the authority HTTP app out of provider application composition", () => {
    const providerApp = source("app.ts");
    expect(providerApp).not.toContain("createAuthorityApp");
  });

  it("keeps authority model registration connection-injected", () => {
    const registry = source("models/authority/authorityModels.ts");
    expect(registry).toContain("createAuthorityModels(connection: Connection)");
    expect(registry).not.toMatch(/mongoose\.models|mongoose\.connection|mongoose\.model\(/);
  });

  it("keeps unconfigured authority readiness fail-closed", () => {
    const routes = source("routes/authority.routes.ts");
    expect(routes).toContain("createUnconfiguredAuthorityReadiness");
    expect(routes).toContain("operationalAccessEnabled: false");
    expect(routes).toContain("res.status(503)");
  });
});
