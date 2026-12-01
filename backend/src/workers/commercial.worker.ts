import { logger } from "../config/logger.js";
import { processCommercialDocumentDeliveries } from "../commercial/invoiceDocuments.js";
import { runCommercialDunningSweep } from "../commercial/dunning.js";
import { runCommercialRenewalSweep } from "../commercial/recurringBilling.js";
import { publishDuePlanVersions } from "../commercial/planVersions.js";

let documentTimer:NodeJS.Timeout|undefined;
let dunningTimer:NodeJS.Timeout|undefined;
let renewalTimer:NodeJS.Timeout|undefined;
let planTimer:NodeJS.Timeout|undefined;
const run=(name:string,task:()=>Promise<unknown>)=>void task().catch(error=>{
  logger.error({worker:name,error:String(error instanceof Error?error.message:error)},"Commercial worker cycle failed");
});

export function startCommercialWorker(){
  if(documentTimer)return;
  // These are pollers over durable database state, not in-memory business schedules.
  // Every operation is idempotent and can safely resume after process restart.
  run("commercial-document-delivery",async()=>processCommercialDocumentDeliveries(20));
  run("commercial-dunning",async()=>runCommercialDunningSweep());
  run("commercial-renewals",async()=>runCommercialRenewalSweep());
  run("commercial-plan-publication",async()=>publishDuePlanVersions());
  documentTimer=setInterval(()=>run("commercial-document-delivery",async()=>processCommercialDocumentDeliveries(20)),60_000);
  dunningTimer=setInterval(()=>run("commercial-dunning",async()=>runCommercialDunningSweep()),5*60_000);
  renewalTimer=setInterval(()=>run("commercial-renewals",async()=>runCommercialRenewalSweep()),15*60_000);
  planTimer=setInterval(()=>run("commercial-plan-publication",async()=>publishDuePlanVersions()),60_000);
  documentTimer.unref();dunningTimer.unref();renewalTimer.unref();planTimer.unref();
  logger.info("Durable commercial billing, dunning, document and plan-version pollers started");
}

export function stopCommercialWorker(){
  for(const timer of [documentTimer,dunningTimer,renewalTimer,planTimer])if(timer)clearInterval(timer);
  documentTimer=undefined;dunningTimer=undefined;renewalTimer=undefined;planTimer=undefined;
}
