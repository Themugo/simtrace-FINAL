import fs from 'node:fs';
const onboarding = fs.readFileSync('app/onboarding/page.tsx', 'utf8');
const register = fs.readFileSync('app/register/page.tsx', 'utf8');
const login = fs.readFileSync('app/login/page.tsx', 'utf8');
const auth = fs.readFileSync('backend/routes/auth.ts', 'utf8');
const checks = [
  ['onboarding requires an authenticated account', /if \(!user\) \{\s*router\.replace\("\/login"\)/.test(onboarding)],
  ['device identifiers are entered explicitly and submitted to the canonical API', /api\.registerDevice\(/.test(onboarding) && /device\.imei\.replace/.test(onboarding)],
  ['device registration failure does not advance or report success', /Device registration failed\. No device was registered\./.test(onboarding) && /setStep\(3\)/.test(onboarding)],
  ['device ownership remains pending until verified', /[Oo]wnership verification is still pending/.test(onboarding) && /OWNERSHIP VERIFICATION PENDING/.test(onboarding)],
  ['family invitations are not falsely marked active', /registered-account invitations/.test(onboarding) && /Not configured/.test(onboarding)],
  ['recovery wizard does not collect a local override PIN or claim law-enforcement dispatch', /does not store an emergency override PIN/.test(onboarding) && !/AES-256/.test(onboarding) && !/Auto-Submit to GSMA/.test(onboarding)],
  ['permissions are not granted by the onboarding wizard', /does not grant browser or mobile permissions/.test(onboarding) && /not enabled by default/.test(onboarding) && /not been granted/.test(onboarding)],
  ['demo identifiers, demo OTPs and fabricated CEIR certificates are absent', !/354892019283741|748201|938104|Demo IMEI|Demo Code|CEIR REGISTERED|100% ACTIVE/.test(onboarding + login + register)],
  ['onboarding no longer advertises remote-lock testing before ownership verification', !/Test Remote Lock/.test(onboarding)],
  ['registration/login OTP uses the real request and verify flow', /requestOtp\(/.test(register) && /verifyOtp\(/.test(register) && /requestOtp\(/.test(login) && /verifyOtp\(/.test(login)],
];
const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({ checks: checks.map(([name, ok]) => ({ name, status: ok ? 'PASS' : 'FAIL' })), passed: checks.length - failed.length, failed: failed.length, status: failed.length ? 'FAIL' : 'PASS' }, null, 2));
if (failed.length) process.exitCode = 1;
