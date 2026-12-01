import { describe, expect, it } from "vitest";
import { hashCustodyEvent } from "../src/services/evidenceCustodyHash.js";

describe("Phase 6 custody event hashing", () => {
  it("is deterministic across object key order", () => {
    const a = { evidenceId: "e1", sequence: 1, metadata: { z: 2, a: 1 }, previousEventHash: "0".repeat(64) };
    const b = { previousEventHash: "0".repeat(64), metadata: { a: 1, z: 2 }, sequence: 1, evidenceId: "e1" };
    expect(hashCustodyEvent(a)).toBe(hashCustodyEvent(b));
  });
  it("changes when a custody event or predecessor hash is modified", () => {
    const event = { evidenceId: "e1", sequence: 2, action: "VIEWED", previousEventHash: "a".repeat(64) };
    expect(hashCustodyEvent(event)).not.toBe(hashCustodyEvent({ ...event, action: "DOWNLOADED" }));
    expect(hashCustodyEvent(event)).not.toBe(hashCustodyEvent({ ...event, previousEventHash: "b".repeat(64) }));
  });
});
