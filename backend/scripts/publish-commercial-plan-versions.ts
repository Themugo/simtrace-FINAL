import { publishDuePlanVersions } from "../src/commercial/planVersions.js";

const result = await publishDuePlanVersions(Number(process.env.PLAN_VERSION_PUBLISH_LIMIT || 50));
process.stdout.write(`${JSON.stringify(result)}\\n`);
if (result.failed.length) process.exitCode = 1;
