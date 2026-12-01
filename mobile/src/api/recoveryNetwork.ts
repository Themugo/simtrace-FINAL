/**
 * Recovery-network API client. Advertiser and scanner calls are ES256-signed installation
 * requests (SIMTRACE-REQ-V1); identity, consent and integrity are decided by the server.
 */
import type { InstallationRecord } from "../services/installationIdentity";
import type { QueuedObservation, UploadResult } from "../services/recoveryNetwork/observationQueue";
import { authenticatedCall, signedInstallationCall } from "./enrollment";

export interface ConsentText {
  consentVersion: string;
  protection: string[];
  scanning: string[];
  beacon: { algorithm: string; serviceUuid: string; rotationPeriodSeconds: number };
}

export interface IssuedBeacon {
  credential: { credentialId?: string; keyVersion: number; rotationPeriodSeconds: number; issuedAt: string; expiresAt: string; status?: string };
  /** 32-byte secret, base64url. Returned once; stored only in the platform keystore. */
  secret: string;
}

export interface ScannerView {
  scannerId: string;
  status: "active" | "suspended" | "withdrawn" | "revoked" | "expired" | string;
  consent: { version: string; givenAt: string; backgroundScanning: boolean; withdrawnAt: string | null };
  expiresAt?: string;
}

export const recoveryNetworkApi = {
  consent: () => authenticatedCall<ConsentText>("GET", "/recovery-network/consent"),

  provisionBeacon: (record: InstallationRecord, deviceId: string) =>
    signedInstallationCall<IssuedBeacon>(record, "POST", "/recovery-network/beacon/credentials", { deviceId }),

  beaconStatus: (record: InstallationRecord, deviceId: string) =>
    signedInstallationCall<{ credential: { keyVersion: number; status: string; expiresAt: string } | null }>(record, "POST", "/recovery-network/beacon/status", { deviceId }),

  registerScanner: (record: InstallationRecord, input: { consentVersion: string; backgroundScanning: boolean; backgroundCapability: string }) =>
    signedInstallationCall<{ scanner: ScannerView; limits: { maxBatchSize: number; hourlyObservations: number } }>(record, "POST", "/recovery-network/scanners", { consent: true, ...input }),

  renewScanner: (record: InstallationRecord, scannerId: string, consentVersion: string) =>
    signedInstallationCall<{ scanner: ScannerView }>(record, "POST", `/recovery-network/scanners/${scannerId}/renew`, { consentVersion }),

  /** Session-only by design: participation can be withdrawn even if the installation key is gone. */
  withdrawScanner: (scannerId: string) => authenticatedCall<{ scanner: ScannerView }>("POST", `/recovery-network/scanners/${scannerId}/withdraw`, {}),

  myScanners: () => authenticatedCall<{ scanners: ScannerView[] }>("GET", "/recovery-network/scanners/mine"),

  uploadObservations: (record: InstallationRecord, scannerId: string, observations: QueuedObservation[]) =>
    signedInstallationCall<{ received: number; results: UploadResult[] }>(record, "POST", "/recovery-network/observations", { scannerId, observations }),
};
