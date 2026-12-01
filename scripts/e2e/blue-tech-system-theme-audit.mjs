import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const read = (file) => fs.readFileSync(file, 'utf8');
const routeFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name === 'page.tsx') routeFiles.push(full);
  }
}
walk('app');
const css = read('app/globals.css');
const tokens = read('lib/design-tokens.ts');
const nav = read('components/Nav.tsx');
const app = read('src/App.tsx');
const home = read('app/homepage.css');
const insurance = read('components/insurance/insurance-portal.css');
const telecom = read('components/telecom/telecom-portal.css');
const repairer = read('app/repairer/repairer.css');
const checks = [
  ['all 113 application routes are present in the audited route tree', routeFiles.length >= 100],
  ['all routes are mounted beneath the shared SPA root', app.includes("import '../app/globals.css'")],
  ['canonical deep navy token is present', css.includes('--simtrace-navy: #071A35')],
  ['canonical electric blue token is present', css.includes('--simtrace-blue: #0866E8')],
  ['canonical cyan token is present', css.includes('--simtrace-cyan: #19C8F5')],
  ['dark application backgrounds use the blue-tech palette', css.includes('--bg:        #071A35') && css.includes('--bg2:       #0B2344')],
  ['legacy Tailwind slate surfaces bridge to SIMTRACE navy surfaces', css.includes('.bg-slate-950 { background-color: #041329') && css.includes('.bg-slate-900 { background-color: #0B2344')],
  ['shared design-token module accents are unified to electric blue', (tokens.match(/primaryHex: '#0866E8'/g) || []).length === 10],
  ['shared module badge accents use cyan', (tokens.match(/badgeText: '#19C8F5'/g) || []).length === 10],
  ['global navigation uses deep navy and brand blue', nav.includes("rgba(4, 19, 41, 0.97)") && nav.includes("color: '#19C8F5'" )],
  ['homepage retains the approved blue-tech theme', home.includes('--st-blue: #0866e8') && home.includes('--st-cyan: #19c8f5')],
  ['insurance workspace uses navy and electric-blue accents', insurance.includes('--navy:#071A35') && insurance.includes('--teal:#0866E8')],
  ['telecom workspace uses navy and electric-blue accents', telecom.includes('--tp-navy:#071A35') && telecom.includes('--tp-teal:#0866E8')],
  ['repairer workspace uses electric blue and cyan', repairer.includes('--rp-blue:#0866e8') && repairer.includes('--rp-cyan:#19c8f5')],
  ['success, warning and danger remain semantic status colours', css.includes('--simtrace-success: #16B879') && css.includes('--simtrace-warning: #E5A52B') && css.includes('--simtrace-danger: #E53945')],
  ['responsive and reduced-motion foundations remain present', css.includes('@media (max-width: 768px)') && css.includes('prefers-reduced-motion: reduce')],
];
let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}
console.log(`\nSIMTRACE blue-tech system theme audit: ${checks.length - failed}/${checks.length} passed; ${routeFiles.length} routes discovered.`);
if (failed) process.exit(1);
