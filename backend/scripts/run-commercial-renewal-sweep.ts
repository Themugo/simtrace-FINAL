import { runCommercialRenewalSweep } from "../src/commercial/recurringBilling.js";
import { closePostgres } from "../src/db/postgres.js";

async function main() {
  try {
    const result = await runCommercialRenewalSweep(Number(process.env.COMMERCIAL_RENEWAL_LOOKAHEAD_DAYS || 3));
    process.stdout.write(`${JSON.stringify({ ok: result.errors.length === 0, ...result })}\n`);
    if (result.errors.length) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "Commercial renewal sweep failed"}\n`);
    process.exitCode = 1;
  } finally {
    await closePostgres().catch(() => undefined);
  }
}
void main();
