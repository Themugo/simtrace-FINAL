import fs from 'node:fs';
const read = (p) => fs.readFileSync(p, 'utf8');
const otp = read('backend/services/otp.ts');
const notify = read('backend/services/notify.ts');
const verification = read('backend/routes/verification.ts');
const auth = read('backend/routes/auth.ts');
const authRoutes = read('backend/src/routes/auth.routes.ts');
const dashboardSecurity = read('backend/services/dashboardSecurity.ts');
const legacyDashboardSecurity = read('backend/legacy/services/dashboardSecurity.ts');
const envTemplate = read('env.production.template');
const api = read('lib/api.ts');
const context = read('lib/auth.tsx');
const login = read('app/login/page.tsx');
const register = read('app/register/page.tsx');
const checks = [
  ['OTP codes use a cryptographically secure random generator', /randomInt\(100000, 1000000\)/.test(otp) && !/Math\.random/.test(otp)],
  ['OTP codes are hashed at rest', /bcrypt\.hash\(code, 10\)/.test(otp)],
  ['missing email/SMS/voice providers fail closed', /status: 503/.test(otp) && /not configured/.test(otp)],
  ['provider send failure deletes the pending code and returns a failure', /VerificationCode\.deleteOne\(\{ destination, channel \}\)/.test(otp) && /status: 502/.test(otp)],
  ['OTP service does not echo or log development codes', !/devCode|console\.log\([^\n]*code/i.test(otp)],
  ['SMS provider requires explicit username and checks recipient acceptance', /AT_API_KEY && process\.env\.AT_USERNAME/.test(otp) && /SMS provider did not accept/.test(notify)],
  ['OTP send is destination-rate-limited', /createdAt: \{ \$gt: new Date\(Date\.now\(\) - 60_000\) \}/.test(verification)],
  ['verification requires a six-digit code and limits attempts', /regex\(\/\^\\d\{6\}\$\//.test(verification) && /MAX_ATTEMPTS/.test(verification)],
  ['verification requires an existing active account and only then issues a session', /User\.findOne\(query\)/.test(verification) && /issueSessionToken/.test(verification) && /not permitted to sign in/.test(verification)],
  ['registration creates a pending account without issuing an access token', /verificationRequired: true/.test(auth) && !/res\.status\(201\)\.json\(\{ token:/.test(auth)],
  ['password login rejects unverified email and phone accounts', /emailVerified !== true/.test(auth) && /phoneVerified !== true/.test(auth)],
  ['canonical OTP routes are mounted under authenticated router rate limiting', /router\.use\("\/verify", authRateLimiter, verificationRoutes\)/.test(authRoutes)],
  ['frontend API uses the mounted send/check endpoints', /\/api\/auth\/verify\/send/.test(api) && /\/api\/auth\/verify\/check/.test(api)],
  ['auth context persists a session only after OTP confirmation', /verifyOtp/.test(context) && /saveToken\(data\.token\)/.test(context)],
  ['login and registration use real OTP request/verification without demo credentials', /requestOtp\(/.test(login) && /verifyOtp\(/.test(login) && /requestOtp\(/.test(register) && /verifyOtp\(/.test(register) && !/Demo OTP|938104|748201|DemoPassword123/.test(login + register)],
  ['legacy phone-verification route delegates to the canonical OTP implementation', /export \{ default \} from "\.\/verification\.js"/.test(read('backend/routes/phone-verification.ts'))],

  ['privileged security OTP hashing requires a dedicated 32-byte secret', /SECRET_HASH_KEY/.test(dashboardSecurity) && /Buffer\.byteLength\(secret/.test(dashboardSecurity) && /SECRET_HASH_KEY=/.test(envTemplate)],
  ['privileged security OTP delivery fails closed and never logs codes', /Promise\.allSettled\(deliveries\)/.test(dashboardSecurity) && !/console\.log\([^\n]*(otpNumber|verificationCode|verificationToken)/i.test(dashboardSecurity)],
  ['password-reset code is sent to the official email string and provider failure is recorded', /sendEmail\(requesterEmail\.officialEmail/.test(dashboardSecurity) && /delivery_failed/.test(dashboardSecurity)],
  ['legacy privileged OTP service delegates to canonical implementation', /dashboardSecurity\.js/.test(legacyDashboardSecurity) && /export \*/.test(legacyDashboardSecurity)],
  ['lost privileged OTP reporting does not imply an unconfigured security-team notification was sent', /notificationState: "not_configured"/.test(dashboardSecurity) && !/Lost OTP notification not implemented/.test(dashboardSecurity)],

];
const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({ checks: checks.map(([name, ok]) => ({ name, status: ok ? 'PASS' : 'FAIL' })), passed: checks.length - failed.length, failed: failed.length, status: failed.length ? 'FAIL' : 'PASS' }, null, 2));
if (failed.length) process.exitCode = 1;
