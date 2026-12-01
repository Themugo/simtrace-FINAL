import fs from "node:fs";
import path from "node:path";
const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const app = read("src/App.tsx");
const page = read("app/business/page.tsx");
const login = read("app/login/page.tsx");
const checks = [
  ["business route registered", app.includes("cleanPath === '/business' || cleanPath.startsWith('/business/')")],
  ["legacy organization route reuses business workstation", app.includes("cleanPath === '/organization'") && app.includes("PageComponent = BusinessWorkstationPage")],
  ["global chrome hidden inside business workspace", app.includes("isBusinessWorkspace")],
  ["grouped function navigation exists", ["WORKSPACE", "DEVICE OPERATIONS", "CUSTOMER OPERATIONS", "ORGANIZATION", "RISK & COMPLIANCE", "ACCOUNT MANAGEMENT"].every(x => page.includes(x))],
  ["shared authentication context used", page.includes("useAuth()")],
  ["logout uses shared auth logout", page.includes("logout(); window.location.assign('/login')") || page.includes('logout(); window.location.assign("/login")')],
  ["business dashboard uses canonical institutional API", page.includes("/api/institutional/dashboard")],
  ["organization creation uses existing institutional API", page.includes("/api/institutional/partners") && page.includes('category: "corporate"')],
  ["staff list uses organization-scoped endpoint", page.includes("/staff`)") || page.includes("/staff`")],
  ["staff invitation uses existing route and acceptance warning", page.includes("inviteStaff") && page.includes("must sign in and accept")],
  ["business inspection workflow is connected", page.includes("/api/business/inspections") && page.includes("createInspection")],
  ["personal IMEI endpoint is not reused", !page.includes("/api/imei/")],
  ["browser back and forward controls exist", page.includes("window.history.back()") && page.includes("window.history.forward()")],
  ["deep link and popstate handling exist", page.includes("popstate") && page.includes("businessSection")],
  ["login safely honors internal next path", login.includes('get("next")') && login.includes('requested.startsWith("//")')],
  ["source audit documentation exists", fs.existsSync(path.join(root, "docs/audit/BUSINESS_ACCOUNT_SOURCE_AUDIT.md"))],
];
const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({ passed: checks.length - failed.length, failed: failed.length, checks: checks.map(([name, ok]) => ({ name, status: ok ? "PASS" : "FAIL" })) }, null, 2));
if (failed.length) process.exit(1);
