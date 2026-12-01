import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const checks = [];
const check = (name, condition) => checks.push({ name, status: condition ? "PASS" : "FAIL" });

const migration = read("supabase/migrations/20261128020000_commercial_runtime_certification.sql");
const commercialMigration = read("supabase/migrations/20261128010000_commercial_operations.sql");
const route = read("backend/src/routes/commercial.routes.ts");
const renewal = read("backend/src/commercial/recurringBilling.ts");
const recon = read("backend/src/commercial/reconciliation.ts");
const packageJson = JSON.parse(read("backend/package.json"));
const runbook = read("docs/COMMERCIAL_RUNTIME_OPERATIONAL_RUNBOOK.md");
const productionEnv = read("env.production.template");

check("runtime migration is additive and creates versioned plan snapshots", migration.includes("create table if not exists commercial_plan_versions"));
check("plan snapshot is immutable after creation", migration.includes("simtrace_protect_plan_version_snapshot"));
check("support access is read-only, customer approved and time-bound", migration.includes("access_mode text not null default 'read_only'") && migration.includes("expires_at timestamptz not null"));
check("provider webhook inbox has unique event identity and verification state", migration.includes("unique(provider, environment, provider_event_id)") && migration.includes("signature_verified boolean not null default false"));
check("settlement imports are tenant-scoped and immutable", migration.includes("unique(organization_id, provider, environment, statement_reference)") && migration.includes("simtrace_protect_settlement_facts"));
check("dunning attempts use stable idempotency", migration.includes("idempotency_key text not null unique"));
check("credit note approval enforces maker-checker", migration.includes("decided_by is null or decided_by <> requested_by"));
check("invoice credited balance is derived from immutable credit-note ledger", migration.includes("credited_minor bigint not null default 0") && migration.includes("Invoice credited balance must equal issued credit-note ledger total"));
check("support scope and requester facts cannot be changed after request", migration.includes("simtrace_protect_support_access_request"));
check("settlement tenant and importer facts are immutable", migration.includes("new.organization_id is distinct from old.organization_id") && migration.includes("new.imported_by is distinct from old.imported_by"));
check("settlement status mismatch is represented as an exception", migration.includes("'status_mismatch'"));
check("settlement import endpoint is mounted with persisted commercial write authorization", route.includes('org.post("/admin/reconciliation/import", requireCommercialWrite'));
check("settlement matching is organization and provider scoped", route.includes("where organization_id=$1 and provider=$2"));
check("settlement imports do not mutate payment attempts", !route.includes("update commercial_payment_attempts set status='succeeded'"));
check("credit-note issuance is independent and transaction-bound", route.includes('org.post("/admin/credit-notes/:approvalId/approve"') && route.includes("credit_note.issued"));
check("credit-note reservations are serialized by locking the invoice", route.includes("where id=$1 and organization_id=$2 for update"));
check("credit-note issuance updates invoice credited balance from issued ledger", route.includes("set credited_minor=$2") && route.includes("status=case when $2::bigint + amount_paid_minor >= total_minor then 'credited' else status end"));
check("payment due calculation deducts issued credit notes", route.includes("total_minor-amount_paid_minor-credited_minor as due_minor"));
check("support access requires customer approval and is scoped to commercial data", route.includes('router.post("/support-access/request"') && route.includes('router.get("/support-access/:id/billing-summary"'));
check("support data endpoint never queries location or evidence tables", (() => {
  const i = route.indexOf('router.get("/support-access/:id/billing-summary"');
  const block = route.slice(i, route.indexOf("org.use(resolveOrganizationContext)", i));
  return !/location|evidence|family_safety|institutional_requests/i.test(block);
})());
check("renewal sweep creates invoice only and does not charge providers", renewal.includes("runCommercialRenewalSweep") && !/insert into commercial_payment_attempts|provider\.charge|stkPush/i.test(renewal));
check("renewal invoice generation is idempotent per subscription period", renewal.includes("renewal:${sub.id}:${periodEnd.toISOString()}") && commercialMigration.includes("commercial_invoice_org_idempotency_idx"));
check("renewal sweep blocks missing/unapproved tax configuration", renewal.includes("blockedByTax") && renewal.includes("reviewed_by is not null"));
check("renewal scheduler expires support access and does not auto-suspend accounts", renewal.includes("status='expired'") && !renewal.includes("status='suspended'"));
check("settlement matching uses BigInt minor units", recon.includes("BigInt(input.expectedMinor)") && recon.includes("BigInt(input.observedMinor)"));
check("commercial renewal command is registered", packageJson.scripts["commercial:renewals"] === "tsx scripts/run-commercial-renewal-sweep.ts");
check("new reconciliation unit tests are registered", packageJson.scripts["test:commercial"].includes("commercial-reconciliation.test.ts"));
check("production template separates MongoDB and PostgreSQL", productionEnv.includes("MONGO_APP_USER=") && productionEnv.includes("MONGO_APP_PASSWORD=") && productionEnv.includes("POSTGRES_URL="));
check("production template defaults payment providers to sandbox and live gate off", productionEnv.includes("MPESA_ENV=sandbox") && productionEnv.includes("COMMERCIAL_LIVE_PAYMENTS_ENABLED=false") && productionEnv.includes("sk_test_"));
check("runbook documents disabled live payments and external release gates", runbook.includes("Live payment processing remains disabled") && runbook.includes("Outstanding production gates"));

const failed = checks.filter((x) => x.status === "FAIL");
console.log(JSON.stringify({ checks, passed: checks.length - failed.length, failed: failed.length, status: failed.length ? "FAIL" : "PASS" }, null, 2));
if (failed.length) process.exitCode = 1;
