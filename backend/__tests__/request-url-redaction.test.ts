import { describe, expect, it } from "vitest";
import { sanitizeRequestUrl } from "../src/security/request-url.js";

describe("request URL log redaction", () => {
  it("redacts callback tokens without removing benign query parameters", () => {
    expect(sanitizeRequestUrl("/api/commercial/webhooks/mpesa?callback_token=secret-value&source=daraja"))
      .toBe("/api/commercial/webhooks/mpesa?callback_token=%5BREDACTED%5D&source=daraja");
  });

  it("redacts token, signature, API key and password query values", () => {
    const result = sanitizeRequestUrl("/hook?access_token=a&signature=b&api_key=c&password=d");
    expect(result).not.toContain("=a&");
    expect(result).not.toContain("=b&");
    expect(result).not.toContain("=c&");
    expect(result).not.toContain("=d");
    expect(result.match(/%5BREDACTED%5D/g)).toHaveLength(4);
  });

  it("drops the query string if URL parsing fails", () => {
    expect(sanitizeRequestUrl("http://[::1?secret=do-not-log")).toBe("http://[::1");
  });
});
