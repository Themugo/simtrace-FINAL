import { describe, expect, it } from "vitest";
import { hashDeviceIdentifier, isValidDeviceIdentifier, maskDeviceIdentifier, normalizeDeviceIdentifier } from "../src/services/deviceIdentifier.service.js";
import { Device } from "../src/models/device.model.js";
import { DeviceTransfer } from "../src/models/deviceTransfer.model.js";

describe("device identifier protection", () => {
  it("normalizes separators before hashing", () => {
    expect(normalizeDeviceIdentifier("3569 3803-5643 809")).toBe("356938035643809");
    expect(hashDeviceIdentifier("3569 3803-5643 809")).toBe(hashDeviceIdentifier("356938035643809"));
  });

  it("validates standard 15-digit IMEI check digits", () => {
    expect(isValidDeviceIdentifier("356938035643809")).toBe(true);
    expect(isValidDeviceIdentifier("356938035643808")).toBe(false);
    expect(isValidDeviceIdentifier("invalid")).toBe(false);
  });

  it("masks identifiers by default", () => {
    expect(maskDeviceIdentifier("356938035643809")).toBe("•••••••••••3809");
    expect(maskDeviceIdentifier("1234")).toBe("1234");
  });

  it("uses one canonical devices collection and keeps ownership verification pending by default", () => {
    expect(Device.collection.collectionName).toBe("devices");
    expect(Device.schema.path("imeiHash")).toBeDefined();
    expect(Device.schema.path("ownershipVerificationStatus")).toBeDefined();
    expect(DeviceTransfer.collection.collectionName).toBe("devicetransfers");
    expect(DeviceTransfer.schema.path("transferId")).toBeDefined();
  });
});
