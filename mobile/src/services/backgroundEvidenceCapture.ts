/**
 * Covert/background camera capture is not supported. Evidence must be captured
 * or selected through a visible, user-initiated flow and submitted to the
 * backend's private quarantine/scanning pipeline.
 */
export async function startBackgroundEvidenceCapture(_deviceId: string, _intervalMinutes = 30): Promise<void> {
  throw new Error("BACKGROUND_EVIDENCE_CAPTURE_UNAVAILABLE: use the visible user-initiated evidence workflow");
}

export async function stopBackgroundEvidenceCapture(): Promise<void> {
  // No background camera task is registered.
}

export async function isEvidenceCaptureRunning(): Promise<boolean> {
  return false;
}
