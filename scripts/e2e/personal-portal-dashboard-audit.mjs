import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const checks = [];
const check = (name, condition, detail = "") => checks.push({ name, status: condition ? "PASS" : "FAIL", detail });

const app = read("src/App.tsx");
const dashboard = read("app/dashboard/page.tsx");
const login = read("app/login/page.tsx");
const portal = read("app/personal/page.tsx");
const nav = read("components/Nav.tsx");
const personalNav = read("components/PersonalAccountNav.tsx");

for (const [route, component] of [
  ["/personal", "PersonalPortalPage"],
  ["/guardian", "GuardianPortalPage"],
  ["/personal/preferences", "PersonalPreferencesPage"],
  ["/personal/emergency", "PersonalEmergencyPage"],
]) {
  check(`Vite application router registers ${route}`, app.includes(`cleanPath === '${route}'`) && app.includes(component));
}
check("Authenticated ordinary users land on personal portal after login", login.includes(': "/personal"'));
check("Legacy /dashboard route redirects ordinary users to personal portal", dashboard.includes('router.replace("/personal")'));
check("Navigation exposes My SIMTRACE personal workspace", nav.includes("href: '/personal'") || nav.includes('href="/personal"'));
check("Personal portal loads device records from authenticated API", portal.includes("api.myDevices()"));
check("Personal portal loads server-enforced family relationship capacity", portal.includes("/api/family-safety/relationships/capacity"));
check("Personal portal loads pending family invitations", portal.includes("/api/family-safety/invitations/pending"));
check("Personal portal loads recent authenticated alerts", portal.includes("api.alerts({ page: '1', limit: '4' })"));
check("Personal portal has explicit alert failure state", portal.includes("alertsLoadFailed"));
check("Personal portal has explicit device failure state", portal.includes("deviceLoadFailed"));
check("Unified seven-area account navigation exposes all seven workspaces", ["Overview", "My Devices", "Family Circle", "Safety Centre", "Location & Privacy", "Activity & Notifications", "Account & Security"].every((label) => personalNav.includes(label)));
for (const [file, name] of [["app/personal/page.tsx","overview"],["app/devices/page.tsx","devices"],["app/guardian/page.tsx","family"],["app/personal/emergency/page.tsx","safety"],["app/location/page.tsx","location/privacy"],["app/alerts/page.tsx","activity/notifications"],["app/profile/page.tsx","account/security"]]) {
  check(`Unified account navigation is mounted on ${name}`, read(file).includes("<PersonalAccountNav />"));
}
check("Personal account route aliases are registered for all areas", ["/personal/devices", "/personal/family", "/personal/safety", "/personal/location", "/personal/privacy", "/personal/activity", "/personal/security"].every((route) => app.includes(route)));
check("Device load failures are not rendered as an empty account", read("app/devices/page.tsx").includes("Could not load your device records") && read("app/devices/page.tsx").includes("deviceLoadError ?"));
check("Alert load failures are not rendered as an empty inbox", read("app/alerts/page.tsx").includes("Notifications could not be loaded") && read("app/alerts/page.tsx").includes("loadError ?"));
check("Personal preferences cannot overwrite defaults after failed load", read("app/personal/preferences/page.tsx").includes("if(!loaded)return") && read("app/personal/preferences/page.tsx").includes("disabled={busy||!loaded||loading}"));
check("Emergency centre requires authenticated account session", read("app/personal/emergency/page.tsx").includes("useAuth()") && read("app/personal/emergency/page.tsx").includes("router.replace('/login')"));
check("Account can revoke all sessions through the persisted server endpoint", read("app/profile/page.tsx").includes("/api/auth/logout-all") && read("backend/routes/auth.ts").includes('router.post("/logout-all"'));
check("Password change stores the replacement session token returned by the server", read("app/profile/page.tsx").includes("saveToken(result.token)") && read("backend/routes/auth.ts").includes("issueSessionToken"));
check("Panic and guardian incident idempotency keys are scoped to the authenticated reporter", read("backend/src/routes/personal-safety.routes.ts").includes("const scopedIdempotencyKey=`${input.reporterUserId}:${input.idempotencyKey}`") && read("backend/src/routes/personal-safety.routes.ts").includes("idempotencyKey:scopedIdempotencyKey"));
check("Personal safety APIs are mounted in the active modular backend router", read("backend/src/routes/index.ts").includes("apiRouter.use(\"/personal-safety\", personalSafetyRoutes)"));
check("Safety Centre loads authenticated incident history from the backend", read("app/personal/emergency/page.tsx").includes("/api/personal-safety/incidents") && read("backend/src/routes/personal-safety.routes.ts").includes('router.get("/incidents"'));
check("Recovery workspace shares the personal account navigation", read("app/recovery/page.tsx").includes("<PersonalAccountNav />"));
check("Password replacement token is persisted after password rotation", read("app/profile/page.tsx").includes("saveToken(result.token)"));
check("Guardian relationship limits remain two per direction in server implementation", read("backend/src/routes/family-safety.routes.ts").includes("MAX_ACTIVE_GUARDIANS_PER_PERSON = 2") && read("backend/src/routes/family-safety.routes.ts").includes("MAX_ACTIVE_DEPENDANTS_PER_GUARDIAN = 2"));
check("Personal emergency flow explains guardian consent and emergency limitations", read("app/personal/emergency/page.tsx").includes("explicitly granted emergency-assistance permission") && read("app/personal/emergency/page.tsx").includes("does not contact police or ambulance automatically"));
check("Personal preferences warn that defaults do not replace individual consent", read("app/personal/preferences/page.tsx").includes("do not replace individual consent grants"));
const profile = read("app/profile/page.tsx");
check("Profile security UI contains no hard-coded TOTP secret or demo code", !profile.includes("SIMTRACE-7X9K-42M1-99LP") && !profile.includes("849201"));
check("Profile security UI does not fabricate WebAuthn registrations or recovery codes", !profile.includes("FIDO2 Security Key #") && !profile.includes("Math.random()") && !profile.includes("YubiKey 5 C NFC (Primary)"));
check("Profile security UI clearly discloses unavailable MFA/passkey integration", profile.includes("No 2FA protection is claimed") && profile.includes("Unavailable until real server-backed enrollment"));

const failed = checks.filter(x => x.status === "FAIL");
console.log(JSON.stringify({ audit: "personal-portal-dashboard", total: checks.length, passed: checks.length - failed.length, failed: failed.length, checks }, null, 2));
if (failed.length) process.exit(1);
