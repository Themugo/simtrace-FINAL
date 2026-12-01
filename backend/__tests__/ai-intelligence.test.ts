import { describe, expect, it } from "vitest";
import { validateAIOutput } from "../src/ai/services/aiOutputValidation.service.js";
import type { AIObservation } from "../src/models/aiExecution.model.js";
import { normalizeRole, hasSecurityPermission } from "../src/security/policy.js";
import { AIProviderRegistry } from "../src/ai/providers/providerRegistry.js";

const source = [{ id: "evt-1" }];
const fact: AIObservation = { kind: "source_fact", text: "One recorded event exists.", sourceRefs: ["evt-1"], truthState: "OBSERVED" };

describe("AI output validation", () => {
  it("accepts source-backed observations", () => {
    expect(validateAIOutput([fact], source).state).toBe("validated");
  });
  it("rejects observations referencing records outside the input set", () => {
    expect(validateAIOutput([{ ...fact, sourceRefs: ["missing"] }], source).state).toBe("rejected");
  });
  it("rejects unsupported conclusive claims about people", () => {
    expect(validateAIOutput([{ ...fact, text: "This proves the person was physically present." }], source).state).toBe("rejected");
  });
  it("requires evidence when no source references exist", () => {
    expect(validateAIOutput([fact], []).state).toBe("insufficient_evidence");
  });
  it("warns when an observation is explicitly inferred", () => {
    expect(validateAIOutput([{ ...fact, truthState: "INFERRED" }], source).state).toBe("validated_with_warnings");
  });
});


describe("AI governance defaults", () => {
  it("normalises supported administrator and investigator aliases", () => {
    expect(normalizeRole("super_admin")).toBe("ADMIN");
    expect(hasSecurityPermission("investigator", "VIEW_INTELLIGENCE")).toBe(true);
  });
  it("keeps external provider processing disabled", () => {
    expect(AIProviderRegistry.status().externalProvidersEnabled).toBe(false);
    expect(AIProviderRegistry.status().externalDataTransferAllowed).toBe(false);
  });
  it("fails closed when external processing is requested", () => {
    expect(() => AIProviderRegistry.assertExternalProcessingAllowed({ capability: "summary", purpose: "investigation", dataClassification: "internal", structuredFacts: [] })).toThrow(/disabled/);
  });
});
