import { afterEach, describe, expect, it } from "vitest";
import { decryptCoordinates, encryptCoordinates } from "../src/services/locationEncryption.service.js";

describe("location coordinate encryption",()=>{
  const original=process.env.LOCATION_ENCRYPTION_KEY;
  afterEach(()=>{ if(original===undefined) delete process.env.LOCATION_ENCRYPTION_KEY; else process.env.LOCATION_ENCRYPTION_KEY=original; });
  it("round-trips coordinates with authenticated encryption",()=>{
    process.env.LOCATION_ENCRYPTION_KEY="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const encrypted=encryptCoordinates(-1.286389,36.817223,{altitudeM:1700,heading:90,speedMps:2});
    expect(encrypted).not.toHaveProperty("latitude");
    expect(decryptCoordinates(encrypted.coordinatesCiphertext,encrypted.coordinatesIv,encrypted.coordinatesTag)).toEqual({latitude:-1.286389,longitude:36.817223,altitudeM:1700,heading:90,speedMps:2});
  });
  it("fails closed when the encryption key is missing or malformed",()=>{
    delete process.env.LOCATION_ENCRYPTION_KEY;
    expect(()=>encryptCoordinates(0,0)).toThrow(/LOCATION_ENCRYPTION_KEY/);
  });
  it("rejects tampered ciphertext",()=>{
    process.env.LOCATION_ENCRYPTION_KEY="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const encrypted=encryptCoordinates(1,2);
    expect(()=>decryptCoordinates((encrypted.coordinatesCiphertext[0]==="A"?"B":"A")+encrypted.coordinatesCiphertext.slice(1),encrypted.coordinatesIv,encrypted.coordinatesTag)).toThrow();
  });
});
