import net from "node:net";
import { AppError } from "../utils/AppError.js";
import { evidenceStorage } from "./deviceEvidenceStorage.service.js";

export type MalwareScanResult = { status: "clean" | "infected"; engine: string; version?: string; scannedAt: Date; signature?: string; correlationId: string };
export interface MalwareScannerProvider {
  readonly name: string;
  scanPrivateObject(input: { provider: string; objectKey: string; sha256: string }): Promise<MalwareScanResult>;
  healthCheck(): Promise<{ configured: boolean; operational: boolean; provider: string; reason?: string }>;
}

/** ClamAV clamd INSTREAM adapter. Evidence bytes are streamed from private storage directly to clamd. */
class ClamAvScanner implements MalwareScannerProvider {
  readonly name = "clamav";
  private readonly host = process.env.EVIDENCE_CLAMAV_HOST || "127.0.0.1";
  private readonly port = Number(process.env.EVIDENCE_CLAMAV_PORT || 3310);
  private readonly timeoutMs = Math.min(Math.max(Number(process.env.EVIDENCE_CLAMAV_TIMEOUT_MS || 120000), 1000), 300000);
  private readonly maxBytes = 10 * 1024 * 1024;
  private async command(command: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port }); let output = ""; let settled = false;
      const timer = setTimeout(() => finish(new Error("ClamAV request timed out.")), this.timeoutMs);
      const finish = (error?: Error) => { if (settled) return; settled = true; clearTimeout(timer); socket.destroy(); error ? reject(error) : resolve(output.replace(/\0/g, "").trim()); };
      socket.setEncoding("utf8"); socket.on("data", chunk => { output += chunk; if (output.includes("\0") || output.includes("\n")) finish(); });
      socket.on("error", error => finish(error)); socket.on("connect", () => socket.write(`${command}\0`));
      socket.on("close", () => { if (!settled) finish(output ? undefined : new Error("ClamAV closed connection without a result.")); });
    });
  }
  async scanPrivateObject(input: { provider: string; objectKey: string; sha256: string }): Promise<MalwareScanResult> {
    if (input.provider !== evidenceStorage.name) throw new AppError("Evidence storage provider does not match the configured scanner source.", 503, "EVIDENCE_SCANNER_SOURCE_MISMATCH");
    const stream = await evidenceStorage.getPrivateObjectStream({ objectKey: input.objectKey });
    const scannerVersion = await this.command("zVERSION").catch(() => "unknown");
    return new Promise(async (resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port }); let response = ""; let settled = false; let sent = 0;
      const correlationId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const timer = setTimeout(() => finish(new Error("ClamAV scan timed out; evidence remains quarantined.")), this.timeoutMs);
      const finish = (error?: Error) => {
        if (settled) return; settled = true; clearTimeout(timer); socket.destroy();
        if (error) return reject(new AppError("Malware scanner is unavailable or did not complete. Evidence remains quarantined.", 503, "EVIDENCE_SCANNER_UNAVAILABLE"));
        const result = response.replace(/\0/g, "").trim();
        if (/^stream: OK$/.test(result)) return resolve({ status: "clean", engine: "ClamAV", version: scannerVersion, scannedAt: new Date(), correlationId });
        const found = result.match(/stream: (.+) FOUND/);
        if (found) return resolve({ status: "infected", engine: "ClamAV", version: scannerVersion, scannedAt: new Date(), signature: found[1], correlationId });
        reject(new AppError("Malware scanner returned an unrecognized response. Evidence remains quarantined.", 503, "EVIDENCE_SCANNER_INVALID_RESPONSE"));
      };
      socket.on("data", chunk => { response += chunk.toString("utf8"); if (response.includes("stream: OK") || response.includes(" FOUND") || response.includes(" ERROR")) finish(); });
      socket.on("error", () => finish(new Error("ClamAV connection failed.")));
      socket.on("connect", async () => {
        try {
          socket.write("zINSTREAM\0");
          for await (const chunk of stream) {
            sent += chunk.byteLength;
            if (sent > this.maxBytes) throw new Error("Evidence exceeds scanner size limit.");
            const header = Buffer.alloc(4); header.writeUInt32BE(chunk.byteLength, 0);
            if (!socket.write(header) || !socket.write(Buffer.from(chunk))) await new Promise<void>(r => socket.once("drain", r));
          }
          const end = Buffer.alloc(4); end.writeUInt32BE(0, 0); socket.write(end);
        } catch (error) { finish(error instanceof Error ? error : new Error("Stream failed.")); }
      });
    });
  }
  async healthCheck() {
    try { const result = await this.command("zPING"); return { configured: true, operational: result === "PONG", provider: this.name, reason: result === "PONG" ? undefined : "Unexpected ClamAV ping response." }; }
    catch { return { configured: true, operational: false, provider: this.name, reason: "ClamAV daemon is unreachable or unhealthy." }; }
  }
}
class UnconfiguredMalwareScanner implements MalwareScannerProvider {
  readonly name = "unconfigured";
  async scanPrivateObject(): Promise<MalwareScanResult> { throw new AppError("Malware scanning is not configured. Evidence cannot be approved.", 503, "EVIDENCE_SCANNER_UNAVAILABLE"); }
  async healthCheck() { return { configured: false, operational: false, provider: this.name, reason: "Scanner not configured." }; }
}
export const malwareScanner: MalwareScannerProvider = process.env.EVIDENCE_SCANNER_PROVIDER === "clamav" ? new ClamAvScanner() : new UnconfiguredMalwareScanner();
