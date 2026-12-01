import { runCommercialDunningSweep } from "../src/commercial/dunning.js";

const result=await runCommercialDunningSweep();
process.stdout.write(`${JSON.stringify(result)}\\n`);
if(result.processed.failed) process.exitCode=1;
