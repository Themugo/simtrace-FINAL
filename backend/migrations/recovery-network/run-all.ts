/** Runs 0001→0004 in order with the same flags (rollback runs 0004→0001). */
import { migrate0001 } from "./0001-canonical-recovery-profiles.js";
import { migrate0002 } from "./0002-scanners-and-beacon-credentials.js";
import { migrate0003 } from "./0003-durable-recovery-sightings.js";
import { migrate0004 } from "./0004-identifier-protection-and-legacy-retirement.js";

const argv = process.argv.slice(2);
const steps = [migrate0001, migrate0002, migrate0003, migrate0004];
(async () => {
  for (const step of argv.includes("--rollback") ? [...steps].reverse() : steps) await step(argv);
})().catch((error) => { console.error(error); process.exit(1); });
