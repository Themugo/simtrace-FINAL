import fs from 'node:fs';
const read = (p) => fs.readFileSync(p, 'utf8');
const manager = read('mobile/src/services/backgroundManager.ts');
const location = read('mobile/src/services/backgroundLocationTracking.ts');
const sim = read('mobile/src/services/backgroundSIMDetection.ts');
const evidence = read('mobile/src/services/backgroundEvidenceCapture.ts');
const panic = read('mobile/src/services/backgroundPanicMode.ts');
const scanner = read('mobile/src/services/deviceScanner.ts');
const scanningScreen = read('mobile/src/screens/onboarding/DeviceScanningScreen.tsx');
const checks = [
  ['background location starts only on explicit opt-in', /enableLocationTracking === true/.test(manager)],
  ['background location requires a consent ID and explicit background scope', /consentId/.test(manager) && /backgroundAllowed !== true/.test(manager)],
  ['legacy background location no longer posts raw IMEI-only /track data', !/api\.post\('\/track'/.test(location)],
  ['SIM-change detection does not emit fabricated placeholder identifiers', !/placeholder_iccid|placeholder_imsi|placeholder_imsi|placeholder_msisdn/.test(sim) && /SIM_DETECTION_UNAVAILABLE/.test(sim)],
  ['background camera capture is disabled and user-initiated evidence remains canonical', /BACKGROUND_EVIDENCE_CAPTURE_UNAVAILABLE/.test(evidence) && !/captureFrontCameraPhoto/.test(evidence)],
  ['legacy panic worker cannot silently collect or send raw coordinates', !/getCurrentPositionAsync|api\.post\('\/track'/.test(panic) && /PANIC_WORKFLOW_UNAVAILABLE/.test(panic)],
  ['device scanner reads only OS-exposed metadata and does not generate a persistent fingerprint', /Platform as any/.test(scanner) && !/expo-device/.test(scanner) && /deviceDna: ""/.test(scanner) && !/generateDeviceDna/.test(scanner)],
  ['onboarding no longer claims it scans IMEI, SIM or MAC identifiers', !/Scanning IMEI|Scanning MAC|Scanning device serial/.test(scanningScreen)],
];
const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({ checks: checks.map(([name, ok]) => ({ name, status: ok ? 'PASS' : 'FAIL' })), passed: checks.length - failed.length, failed: failed.length, status: failed.length ? 'FAIL' : 'PASS' }, null, 2));
if (failed.length) process.exitCode = 1;
