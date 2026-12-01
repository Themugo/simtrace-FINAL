// Background service coordinator. All location activity is explicit, consent-bound,
// scope-bound and expiring. SIM polling and background camera capture are disabled.
import locationTrackingService from "./locationTracking";
import {
  startBackgroundEvidenceCapture,
  stopBackgroundEvidenceCapture,
  isEvidenceCaptureRunning,
} from "./backgroundEvidenceCapture";
import { isPanicModeActive } from "./backgroundPanicMode";

export interface BackgroundServicesConfig {
  /** Legacy local device reference; never used as a carrier-location credential. */
  imei: string;
  locationSession?: {
    deviceId: string;
    consentId: string;
    expiresAt: string;
    backgroundAllowed: boolean;
  };
  enableLocationTracking?: boolean;
  enableSIMDetection?: boolean;
  enableEvidenceCapture?: boolean;
  evidenceCaptureInterval?: number;
}

export class BackgroundServicesManager {
  private deviceId: string | null = null;
  private evidenceCaptureEnabled = false;

  async initialize(config: BackgroundServicesConfig): Promise<void> {
    this.deviceId = config.locationSession?.deviceId || null;

    if (config.enableLocationTracking === true) {
      const session = config.locationSession;
      if (!session?.deviceId || !session.consentId || !session.expiresAt || session.backgroundAllowed !== true) {
        throw new Error("LOCATION_AUTHORIZATION_REQUIRED: background tracking is opt-in and requires a valid consent session");
      }
      const started = await locationTrackingService.startTracking(
        session.deviceId, session.consentId, session.expiresAt, true,
      );
      if (!started) throw new Error("BACKGROUND_LOCATION_PERMISSION_DENIED");
    }

    if (config.enableSIMDetection === true) {
      throw new Error("SIM_DETECTION_UNAVAILABLE: no verified native SIM identity provider is installed");
    }

    if (config.enableEvidenceCapture === true) {
      await startBackgroundEvidenceCapture(config.imei, config.evidenceCaptureInterval || 30);
      this.evidenceCaptureEnabled = true;
    }
  }

  async stopAll(): Promise<void> {
    await locationTrackingService.stopTracking();
    if (this.evidenceCaptureEnabled) {
      await stopBackgroundEvidenceCapture();
      this.evidenceCaptureEnabled = false;
    }
  }

  async updateConfig(config: Partial<BackgroundServicesConfig>): Promise<void> {
    if (config.enableLocationTracking === true) {
      const session = config.locationSession;
      if (!session?.deviceId || !session.consentId || !session.expiresAt || session.backgroundAllowed !== true) {
        throw new Error("LOCATION_AUTHORIZATION_REQUIRED: a current consent session is required");
      }
      const started = await locationTrackingService.startTracking(
        session.deviceId, session.consentId, session.expiresAt, true,
      );
      if (!started) throw new Error("BACKGROUND_LOCATION_PERMISSION_DENIED");
      this.deviceId = session.deviceId;
    } else if (config.enableLocationTracking === false) {
      await locationTrackingService.stopTracking();
    }

    if (config.enableSIMDetection === true) {
      throw new Error("SIM_DETECTION_UNAVAILABLE: no verified native SIM identity provider is installed");
    }

    if (config.enableEvidenceCapture === true) {
      await startBackgroundEvidenceCapture(this.deviceId || config.imei || "", config.evidenceCaptureInterval || 30);
      this.evidenceCaptureEnabled = true;
    } else if (config.enableEvidenceCapture === false && this.evidenceCaptureEnabled) {
      await stopBackgroundEvidenceCapture();
      this.evidenceCaptureEnabled = false;
    }
  }

  async getStatus(): Promise<{
    locationTracking: boolean;
    simDetection: boolean;
    evidenceCapture: boolean;
    panicMode: boolean;
  }> {
    const location = await locationTrackingService.getTrackingStatus();
    return {
      locationTracking: location.isTracking,
      simDetection: false,
      evidenceCapture: await isEvidenceCaptureRunning(),
      panicMode: isPanicModeActive(),
    };
  }

  async activatePanic(): Promise<void> {
    throw new Error("PANIC_WORKFLOW_UNAVAILABLE: use the platform's verified emergency-contact procedure until the canonical workflow is mounted");
  }

  async deactivatePanic(): Promise<void> {
    throw new Error("PANIC_WORKFLOW_UNAVAILABLE: no panic session is active in this build");
  }
}

export const backgroundServicesManager = new BackgroundServicesManager();
