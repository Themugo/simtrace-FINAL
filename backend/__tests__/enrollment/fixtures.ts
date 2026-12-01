/**
 * MOCKED provider fixtures.
 *  - Google Play Integrity: fake `fetch` standing in for Google's OAuth and
 *    decodeIntegrityToken endpoints. The verdict payload shape follows Google's documented
 *    `tokenPayloadExternal`. Not a call to Google.
 *  - Apple App Attest: a SYNTHETIC PKI generated with the local OpenSSL CLI (test root CA →
 *    intermediate → credential certificate carrying the 1.2.840.113635.100.8.2 nonce
 *    extension). Not Apple-issued; proves the verification algorithm, not Apple trust.
 */
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodeCbor } from "../../src/services/enrollment/attestation/cbor.js";
import { GooglePlayIntegrityVerifier } from "../../src/services/enrollment/attestation/playIntegrity.js";

// ── Play Integrity (mocked Google endpoints) ────────────────────────────────

export const PI_PACKAGE = "site.simtrace.app";
export const PI_CERT_HEX = "AB".repeat(32);

export function mockedPlayIntegrity() {
  const tokens = new Map<string, any>();
  const calls: string[] = [];
  let unreachable = false;
  const serviceAccount = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const fetchImpl = async (url: string, init: { body: string }) => {
    calls.push(url);
    if (unreachable) throw new Error("network down");
    if (url.includes("oauth2")) return { ok: true, status: 200, json: async () => ({ access_token: "mock-access-token", expires_in: 3600 }) };
    const { integrity_token } = JSON.parse(init.body);
    const payload = tokens.get(integrity_token);
    if (!payload) return { ok: false, status: 400, json: async () => ({ error: { message: "invalid token" } }) };
    return { ok: true, status: 200, json: async () => ({ tokenPayloadExternal: payload }) };
  };
  const verifier = new GooglePlayIntegrityVerifier({
    packageName: PI_PACKAGE,
    serviceAccountJson: JSON.stringify({ client_email: "pi@simtrace-test.iam.gserviceaccount.com", private_key: serviceAccount.privateKey.export({ format: "pem", type: "pkcs8" }) }),
    allowedCertificateSha256: [PI_CERT_HEX],
    requireLicensed: false,
    maxTokenAgeSeconds: 300,
  }, fetchImpl as any);
  return {
    verifier,
    calls,
    setUnreachable(value: boolean) { unreachable = value; },
    /** Registers a token whose decoded payload is `payload` (what Google would return). */
    issue(payload: any): string { const token = `pi.${crypto.randomBytes(24).toString("base64url")}`; tokens.set(token, payload); return token; },
    goodPayload(requestHash: string, now: Date, overrides: Record<string, any> = {}) {
      return {
        requestDetails: { requestPackageName: PI_PACKAGE, requestHash, timestampMillis: String(now.getTime() - 2000) },
        appIntegrity: { appRecognitionVerdict: "PLAY_RECOGNIZED", packageName: PI_PACKAGE, certificateSha256Digest: [Buffer.from(PI_CERT_HEX, "hex").toString("base64url")], versionCode: "240" },
        deviceIntegrity: { deviceRecognitionVerdict: ["MEETS_DEVICE_INTEGRITY"] },
        accountDetails: { appLicensingVerdict: "LICENSED" },
        ...overrides,
      };
    },
  };
}

// ── App Attest (synthetic PKI) ──────────────────────────────────────────────

export const AA_TEAM = "TEAMID1234";
export const AA_BUNDLE = "site.simtrace.app";

function openssl(args: string[], cwd: string) {
  execFileSync("openssl", args, { cwd, stdio: "pipe" });
}

export interface SyntheticPki { dir: string; rootPem: string; intermediateKey: string; intermediatePem: string; otherRootPem: string }

export function syntheticPki(): SyntheticPki {
  const dir = mkdtempSync(join(tmpdir(), "simtrace-aa-"));
  writeFileSync(join(dir, "ca.ext"), "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n");
  openssl(["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-384", "-nodes", "-keyout", "root.key", "-out", "root.pem", "-days", "30", "-subj", "/CN=SIMTRACE TEST App Attestation Root"], dir);
  openssl(["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-384", "-nodes", "-keyout", "other.key", "-out", "other.pem", "-days", "30", "-subj", "/CN=Untrusted Root"], dir);
  openssl(["req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-384", "-nodes", "-keyout", "int.key", "-out", "int.csr", "-subj", "/CN=SIMTRACE TEST App Attestation CA 1"], dir);
  openssl(["x509", "-req", "-in", "int.csr", "-CA", "root.pem", "-CAkey", "root.key", "-CAcreateserial", "-out", "int.pem", "-days", "20", "-extfile", "ca.ext"], dir);
  return { dir, rootPem: readFileSync(join(dir, "root.pem"), "utf8"), intermediateKey: join(dir, "int.key"), intermediatePem: readFileSync(join(dir, "int.pem"), "utf8"), otherRootPem: readFileSync(join(dir, "other.pem"), "utf8") };
}

function pemToDer(pem: string): Buffer {
  return Buffer.from(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""), "base64");
}

export function uncompressedPoint(publicKey: crypto.KeyObject): Buffer {
  const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]);
}

export function buildAttestation(pki: SyntheticPki, input: {
  clientDataHash: Buffer; teamId?: string; bundleId?: string; aaguid?: Buffer; counter?: number; signWithRoot?: "trusted" | "untrusted"; nonceOverride?: Buffer;
}) {
  const key = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const keyIdBytes = crypto.createHash("sha256").update(uncompressedPoint(key.publicKey)).digest();
  const rpIdHash = crypto.createHash("sha256").update(`${input.teamId ?? AA_TEAM}.${input.bundleId ?? AA_BUNDLE}`).digest();
  const counter = Buffer.alloc(4); counter.writeUInt32BE(input.counter ?? 0);
  const credLen = Buffer.alloc(2); credLen.writeUInt16BE(32);
  const aaguid = input.aaguid ?? Buffer.concat([Buffer.from("appattest"), Buffer.alloc(7)]);
  const cose = encodeCbor(new Map<any, any>([[1, 2], [3, -7]]));
  const authData = Buffer.concat([rpIdHash, Buffer.from([0x40]), counter, aaguid, credLen, keyIdBytes, cose]);
  const nonce = input.nonceOverride ?? crypto.createHash("sha256").update(Buffer.concat([authData, input.clientDataHash])).digest();
  const dir = pki.dir;
  const tag = crypto.randomBytes(4).toString("hex");
  writeFileSync(join(dir, `leaf-${tag}.key`), key.privateKey.export({ format: "pem", type: "pkcs8" }));
  writeFileSync(join(dir, `leaf-${tag}.ext`), `1.2.840.113635.100.8.2=DER:30:24:A1:22:04:20:${nonce.toString("hex").match(/../g)!.join(":")}\n`);
  openssl(["req", "-new", "-key", `leaf-${tag}.key`, "-out", `leaf-${tag}.csr`, "-subj", `/CN=${keyIdBytes.toString("hex")}`], dir);
  const issuer = input.signWithRoot === "untrusted"
    ? ["-CA", "other.pem", "-CAkey", "other.key"]
    : ["-CA", "int.pem", "-CAkey", "int.key"];
  openssl(["x509", "-req", "-in", `leaf-${tag}.csr`, ...issuer, "-CAcreateserial", "-out", `leaf-${tag}.pem`, "-days", "10", "-extfile", `leaf-${tag}.ext`], dir);
  const leafDer = pemToDer(readFileSync(join(dir, `leaf-${tag}.pem`), "utf8"));
  const attestationObject = encodeCbor(new Map<any, any>([
    ["fmt", "apple-appattest"],
    ["attStmt", new Map<any, any>([["x5c", [leafDer, pemToDer(pki.intermediatePem)]], ["receipt", crypto.randomBytes(64)]])],
    ["authData", authData],
  ])).toString("base64");
  let assertionCounter = 0;
  return {
    key,
    keyId: keyIdBytes.toString("base64"),
    attestationObject,
    /** Produces an App Attest assertion over clientData, like DCAppAttestService.generateAssertion. */
    assert(clientData: string, counterOverride?: number) {
      const next = counterOverride ?? (assertionCounter += 1);
      const c = Buffer.alloc(4); c.writeUInt32BE(next);
      const authenticatorData = Buffer.concat([rpIdHash, Buffer.from([0x00]), c]);
      const assertionNonce = crypto.createHash("sha256").update(Buffer.concat([authenticatorData, crypto.createHash("sha256").update(clientData).digest()])).digest();
      const signature = crypto.sign("sha256", assertionNonce, { key: key.privateKey, dsaEncoding: "der" });
      return encodeCbor(new Map<any, any>([["signature", signature], ["authenticatorData", authenticatorData]])).toString("base64");
    },
  };
}
