import fs from 'node:fs';
const config = fs.readFileSync('mobile/app.json', 'utf8');
const screen = fs.readFileSync('mobile/src/screens/onboarding/PermissionRequestScreen.tsx', 'utf8');
const restricted = ['READ_SMS', 'RECEIVE_SMS', 'READ_PHONE_STATE', 'READ_PHONE_NUMBERS'];
const checks = [
  ['Android manifest does not request SMS or broad telephony permissions', restricted.every(p => !config.includes(p))],
  ['iOS app does not declare unnecessary contacts permission', !config.includes('NSContactsUsageDescription')],
  ['onboarding does not invoke legacy broad permission requests', !/expo-permissions|Permissions\.askAsync|Permissions\.SMS|Permissions\.PHONE/.test(screen)],
  ['onboarding explicitly describes manual OTP verification and identifier limitations', /one-time code/.test(screen) && /does not read your SMS inbox/.test(screen) && /does not claim unrestricted access/.test(screen)],
];
const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({ checks: checks.map(([name, ok]) => ({ name, status: ok ? 'PASS' : 'FAIL' })), passed: checks.length - failed.length, failed: failed.length, status: failed.length ? 'FAIL' : 'PASS' }, null, 2));
if (failed.length) process.exitCode = 1;
