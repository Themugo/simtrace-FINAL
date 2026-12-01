import PDFDocument from "pdfkit";
import { createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { BusinessReportArtifact } from "../models/businessCommercial.model.js";

export async function generatePrivateBusinessReportPdf(input: {
  reportId: string; organizationId: string; branchId?: string; generatedBy: string;
  reportRef: string; snapshot: Record<string, any>;
}) {
  const root = path.resolve(process.env.BUSINESS_REPORT_STORAGE_DIR || path.join(process.cwd(), "private-business-reports"));
  await mkdir(root,{recursive:true,mode:0o700});
  const storageKey = `${input.organizationId}/${crypto.randomUUID()}.pdf`;
  const target = path.resolve(root,storageKey);
  if (!target.startsWith(root + path.sep)) throw new Error("Invalid private report storage key");
  await mkdir(path.dirname(target),{recursive:true,mode:0o700});
  const doc = new PDFDocument({size:"A4",margin:48,info:{Title:`SIMTRACE Inspection ${input.reportRef}`,Author:"SIMTRACE"}});
  const hash = crypto.createHash("sha256"); let sizeBytes=0;
  const output=createWriteStream(target,{flags:"wx",mode:0o600});
  doc.on("data",(chunk:Buffer)=>{hash.update(chunk);sizeBytes+=chunk.length;});
  const completed=new Promise<void>((resolve,reject)=>{output.on("finish",resolve);output.on("error",reject);doc.on("error",reject);});
  doc.pipe(output);
  doc.fontSize(20).fillColor("#102a43").text("SIMTRACE", {continued:true}).fontSize(9).fillColor("#486581").text("  DEVICE INSPECTION REPORT",{align:"right"});
  doc.moveDown().strokeColor("#d9e2ec").moveTo(48,100).lineTo(547,100).stroke();
  doc.moveDown(2).fontSize(15).fillColor("#102a43").text(input.reportRef);
  const rows: Array<[string,string]> = [
    ["Inspection reference",String(input.snapshot.inspectionRef||"")],
    ["Organization",String(input.snapshot.organizationName||"")],
    ["Branch",String(input.snapshot.branchName||"Not specified")],
    ["Inspection date",String(input.snapshot.createdAt||"")],
    ["Device",`${input.snapshot.brand||""} ${input.snapshot.model||""} (${input.snapshot.deviceType||""})`],
    ["IMEI",String(input.snapshot.maskedImei||"")],
    ["Purpose",String(input.snapshot.purpose||"")],
    ["Verification source",String(input.snapshot.verification?.source||"")],
    ["Result",String(input.snapshot.verification?.result||"")],
    ["Checked at",String(input.snapshot.verification?.checkedAt||"")],
    ["Result detail",String(input.snapshot.verification?.message||"")],
  ];
  doc.moveDown();
  for(const [label,value] of rows){doc.fontSize(9).fillColor("#627d98").text(label.toUpperCase());doc.fontSize(11).fillColor("#102a43").text(value||"—",{width:490});doc.moveDown(.7);}
  doc.moveDown().fontSize(8).fillColor("#627d98").text("SIMTRACE internal and external verification results are limited to the sources expressly identified in this report. A result is not universal registry clearance. This report contains masked device identifiers only.");
  doc.end(); await completed;
  const fileStat=await stat(target); const sha256=hash.digest("hex");
  const artifact=await BusinessReportArtifact.create({reportId:input.reportId,organizationId:input.organizationId,branchId:input.branchId||null,storageKey,sha256,sizeBytes:fileStat.size,generatedBy:input.generatedBy});
  return artifact;
}
export function resolvePrivateBusinessReportPath(storageKey:string) {
  const root=path.resolve(process.env.BUSINESS_REPORT_STORAGE_DIR||path.join(process.cwd(),"private-business-reports"));
  const target=path.resolve(root,storageKey);
  if(!target.startsWith(root+path.sep)) throw new Error("Invalid report path");
  return target;
}
