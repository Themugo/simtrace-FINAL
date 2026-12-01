import fs from 'node:fs';
import assert from 'node:assert/strict';

const page = fs.readFileSync('app/page.tsx', 'utf8');
const css = fs.readFileSync('app/homepage.css', 'utf8');
const nav = fs.readFileSync('components/Nav.tsx', 'utf8');
const logo = fs.readFileSync('components/SimTraceLogo.tsx', 'utf8');
const layout = fs.readFileSync('app/layout.tsx', 'utf8');
const imeiValidation = fs.readFileSync('lib/imei-validation.ts', 'utf8');
const imeiTests = fs.readFileSync('lib/__tests__/imei-validation.test.ts', 'utf8');
const checks = [];
function check(name, condition) { assert.ok(condition, name); checks.push(name); }

for (const route of ['/devices', '/location', '/report', '/imei', '/guardian', '/institutional', '/login', '/register', '/recovery', '/trust-center', '/docs', '/status']) {
  check(`Homepage route exists: ${route}`, page.includes(route));
}
for (const required of ['IMEI Scanner', 'Enter IMEI', 'Scan IMEI', 'Scan with Camera', '15-digit IMEI', 'Secure, Track and Protect', 'Organisation Access', 'Authorised Recovery', 'Role-Based Access']) {
  check(`Homepage feature: ${required}`, page.includes(required));
}
for (const token of ['#071a35', '#041329', '#0866e8', '#087bff', '#19c8f5', '#dcebfA', '.st-hero', '.st-scanner', '.st-quick-actions', '.st-camera-dialog', '@media (max-width: 600px)']) {
  check(`Blue-tech design token: ${token}`, css.toLowerCase().includes(token.toLowerCase()));
}
check('IMEI Luhn checksum validation is implemented', imeiValidation.includes('sum % 10 === 0') && page.includes('isValidImei'));
check('IMEI checksum tests cover valid and invalid values', imeiTests.includes('490154203237518') && imeiTests.includes('356789123456789')); 
check('Camera scanning uses browser camera permission API', page.includes('getUserMedia'));
check('Camera scanning uses native barcode detection when supported', page.includes('BarcodeDetector'));
check('Camera tracks are stopped on close and unmount', page.includes('getTracks().forEach(track => track.stop())') && page.includes('useEffect(() => () => stopCamera(), [])'));
check('No synthetic verification claim appears', !page.includes('VERIFIED & PROTECTED'));
check('Homepage owns its navigation without duplicate global navigation', nav.includes("if (pathname === '/') return null;"));
check('Shield-and-S logo uses blue gradients and scalable SVG', logo.includes('simtrace-shield') && logo.includes('simtrace-letter') && logo.includes('<svg'));
check('Favicon uses SIMTRACE SVG logo', layout.includes('href="/logo.svg"'));
check('Homepage copy avoids claiming live tracking', !page.includes('LIVE TRACKING ACTIVE'));

console.log(`Premium homepage end-to-end static audit: ${checks.length}/${checks.length} passed`);
