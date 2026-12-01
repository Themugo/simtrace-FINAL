# Institutional and Telecom Integration Setup

## 1. Database

The institutional models use the existing MongoDB/Mongoose connection. Apply the additive index migration from `backend/` only after backing up the target database:

```bash
npm run migrate:institutional
```

The script requires `MONGO_URI`, creates any missing institutional collections, and calls `createIndexes()` for the institutional models. It does not drop collections, rewrite existing records or migrate legacy `Organization`/`Partner` records into the new institutional domain.

## 2. Private institutional evidence

The evidence workflow reuses the existing private S3-compatible evidence storage and ClamAV scanning services. Required environment variables:

```dotenv
EVIDENCE_S3_ENDPOINT=https://your-private-s3-endpoint
EVIDENCE_S3_REGION=your-region
EVIDENCE_S3_BUCKET=your-private-evidence-bucket
EVIDENCE_S3_ACCESS_KEY_ID=from-secret-manager
EVIDENCE_S3_SECRET_ACCESS_KEY=from-secret-manager
EVIDENCE_S3_SESSION_TOKEN=
EVIDENCE_S3_FORCE_PATH_STYLE=true
EVIDENCE_SCANNER_PROVIDER=clamav
EVIDENCE_CLAMAV_HOST=private-clamav-service
EVIDENCE_CLAMAV_PORT=3310
EVIDENCE_CLAMAV_TIMEOUT_MS=120000
```

Provision credentials through the deployment secret manager. Do not commit actual values. Keep the bucket private, block public ACLs, use least-privilege bucket permissions and configure browser CORS only for the exact SIMTRACE frontend origin and required PUT headers. The application accepts PDF/JPEG/PNG/WebP evidence up to 10 MB, verifies SHA-256 and size, and does not allow evidence to be used until malware scanning returns clean.

If storage or scanner health is unavailable, evidence upload/approval must fail closed. Do not replace this with local public uploads or a mock scanner.

## 3. Institution onboarding

1. A SIMTRACE user opens `/institutional` and submits an institution profile.
2. The institution uploads registration/licence evidence into the private evidence vault.
3. A separate SIMTRACE administrator reviews and verifies the evidence.
4. The institution submits an agreement document and enters the agreement review lifecycle.
5. Institutional and SIMTRACE signature evidence is recorded before execution and activation.
6. A separate SIMTRACE administrator grants only an executable scope supported by the agreement category and permitted purpose.
7. The partner becomes operational only after the approved scope workflow completes.
8. Institution staff must accept invitations before they become active members.

## 4. Initial executable scope

Only `account.verify` is executable in this release. It returns a minimal yes/no account-existence result and does not disclose profile, family, location, contact or device data. Other scope catalogue entries are intentionally blocked from grant until their real internal service or provider adapter exists and is certified.

## 5. Telecom providers

The provider catalogue is seeded through the SIMTRACE governance console. Catalogue entries are tracking records, not provider partnerships. Do not enter production credentials or activate a provider unless the provider's Kenya-specific API product, legal/commercial agreement, signature verification rules, sandbox tests and production approval have all been independently confirmed.

Provider webhook events return a fail-closed response until a provider-specific verifier and replay/idempotency handling are implemented. No generic adapter may infer location, SIM-registration, call-record or SMS access from a payment or developer portal.

## 6. Verification commands

From project root:

```bash
npm run validate:institutional
node scripts/e2e/static-application-audit.mjs
node scripts/e2e/import-integrity.mjs
node scripts/e2e/runtime-contract-audit.mjs
```

From `backend/`, after installing the lockfile dependencies and configuring a test MongoDB environment:

```bash
npm run test:institutional
npm run type-check
npm run build
```

The static checks do not replace runtime tests, database migration verification, browser journeys, external provider sandbox certification or legal review.
