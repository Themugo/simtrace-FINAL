import fs from 'node:fs';
const read = p => fs.readFileSync(p, 'utf8');
const portal = read('components/telecom/TelecomOperationsPortal.tsx');
const css = read('components/telecom/telecom-portal.css');
const app = read('src/App.tsx');
const page = read('app/telecom/dashboard/page.tsx');
const alias = read('app/telecom-portal/page.tsx');
const adapter = read('backend/src/services/telecom/provider-adapter.ts');
const mobile = read('mobile/src/screens/telecom/TelecomDashboardScreen.tsx');
const checks = [
 ['Dedicated telecom workspace component exists', portal.includes('function TelecomOperationsPortal')],
 ['Overview reports no connected operators without inventing counts', portal.includes('Connected operators') && portal.includes('value="0"') && portal.includes('No verified live integrations')],
 ['Recovery request submission remains disabled without provider approval', portal.includes('Operator request submission is disabled') && portal.includes('disabled title="Requires verified operator integration"')],
 ['SIM associations explain effective-dated history and non-ownership status', portal.includes('time-bound') && portal.includes('not permanent ownership proof')],
 ['Network intelligence clearly distinguishes cell sector from GPS', portal.includes('A cell-sector estimate is not GPS')],
 ['Network intelligence does not claim connected data source', portal.includes('No network intelligence source is connected')],
 ['Operator cards keep Safaricom, Airtel and Telkom separate', ['Safaricom Kenya','Airtel Kenya','Telkom Kenya'].every(x => portal.includes(x))],
 ['Partner onboarding tracks agreements, scopes, sandbox and production approval', portal.includes('Executed service and data-sharing agreements') && portal.includes('Sandbox credentials') && portal.includes('Written production approval')],
 ['Portal explicitly disclaims payment API as subscriber data entitlement', portal.includes('Payment API access') && portal.includes('does not imply access to subscriber identity')],
 ['Compliance area includes lawful purpose and case assignment controls', portal.includes('Case assignment and lawful purpose') && portal.includes('Consent or legal authority')],
 ['Team roles separate owner, admin, engineer, operations and compliance', ['Organization Owner','Organization Administrator','Integration Engineer','Network Operations Officer','Compliance Officer','Read-only Auditor'].every(x => portal.includes(x))],
 ['Empty states do not fabricate operator events or records', portal.includes('No sample events are shown') && portal.includes('does not create sample access records')],
 ['Responsive navigation and mobile breakpoint are implemented', css.includes('@media(max-width:760px)') && css.includes('tp-sidebar-open')],
 ['Tablet and compact-mobile breakpoints are implemented', css.includes('@media(max-width:1100px)') && css.includes('@media(max-width:390px)')],
 ['Telecom dashboard route serves the new portal', page.includes('TelecomOperationsPortal')],
 ['Telecom portal alias serves the new portal', alias.includes('TelecomOperationsPortal')],
 ['SPA maps telecom URLs to the dedicated portal', app.includes("cleanPath === '/telecom' || cleanPath === '/telecom/dashboard'") && app.includes("cleanPath === '/telecom-portal' || cleanPath === '/institutional/telecom/detection'")],
 ['Global chrome is suppressed for dedicated telecom workspace', app.includes("path === '/telecom-portal'") && app.includes("if (path === '/' || isBusinessWorkspace || isTelecomWorkspace || isInsuranceWorkspace) return null")],
 ['Unconfigured provider adapter remains fail-closed', adapter.includes('provider_adapter_not_configured') && adapter.includes('return { valid: false }')],
 ['No production adapter or telecom provider entitlement was added', !portal.includes('registerTelecomProviderAdapter(') && !portal.includes('productionConnected = true')],
 ['Native mobile telecom dashboard uses preview-only operator workflows', mobile.includes('NO LIVE PROVIDER CONNECTION') && mobile.includes('Preview mode')],
 ['Native mobile dashboard removes triangulation actions and fake percentage trends', !mobile.includes('triangulateDevice') && !mobile.includes('Triangulate Device') && !mobile.includes('trend=')],
 ['Native mobile dashboard uses explicit no-data and partner-pending states', mobile.includes('No verified activity') && mobile.includes('Entitlement unverified')],
];
let failed=0;
for (const [label,ok] of checks) { console.log(`${ok?'PASS':'FAIL'} ${label}`); if(!ok) failed++; }
console.log(`\nTelecom portal audit: ${checks.length-failed}/${checks.length} passed.`);
if(failed) process.exit(1);
