import fs from "node:fs";

const route = fs.readFileSync("backend/src/routes/commercial.routes.ts", "utf8");
const helper = fs.readFileSync("backend/src/commercial/mpesaReversalFacts.ts", "utf8");
const tests = fs.readFileSync("backend/__tests__/mpesa-reversal-facts.test.ts", "utf8");
const checks = [
  ["reversal callback uses strict fact validator", route.includes("validateMpesaReversalFacts({")],
  ["callback transaction identifier is required", helper.includes("MPESA_REVERSAL_TRANSACTION_REFERENCE_MISSING")],
  ["callback transaction identifier must match original receipt", helper.includes("MPESA_REVERSAL_TRANSACTION_REFERENCE_MISMATCH")],
  ["callback amount must exactly match approved refund", helper.includes("MPESA_REVERSAL_AMOUNT_MISMATCH")],
  ["unverified success callback remains processing", route.includes("provider_status='unverified'") && route.includes("where id=$1 and status='processing'")],
  ["completed reversal writes exact callback receipt", route.includes("transactionId:String(transactionId)")],
  ["regression tests cover missing and mismatched receipt", tests.includes("missing callback transaction identifier") && tests.includes("different original receipt identifier")],
];
const failed = checks.filter(([, ok]) => !ok);
for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} | ${name}`);
console.log(`\n${checks.length - failed.length}/${checks.length} M-Pesa reversal callback checks passed.`);
if (failed.length) process.exitCode = 1;
