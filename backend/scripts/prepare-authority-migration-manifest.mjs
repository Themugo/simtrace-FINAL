#!/usr/bin/env node
/**
 * Generates a source-level migration manifest. It never connects to a database,
 * exports records, or mutates source/target data. Collection counts and indexes
 * must be filled by an authority-authorized rehearsal process.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const cwd = process.cwd();
const projectRoot = fs.existsSync(path.join(cwd, "backend/src/models")) ? cwd : path.resolve(cwd, "..");
const backendRoot = path.join(projectRoot, "backend");
const domains = [
  ["GovernmentAdoption", "lawEnforcementGovernance.model.ts", "HIGH", "authority_governance"],
  ["GovernanceEvent", "lawEnforcementGovernance.model.ts", "HIGH", "authority_audit"],
  ["GovernanceUnit", "lawEnforcementGovernance.model.ts", "HIGH", "authority_governance"],
  ["GovernmentOfficerIdentity", "lawEnforcementOfficer.model.ts", "RESTRICTED", "authority_personnel"],
  ["OfficerInvitation", "lawEnforcementOfficer.model.ts", "RESTRICTED", "authority_personnel"],
  ["GovernmentOfficerAppointment", "lawEnforcementOfficer.model.ts", "RESTRICTED", "authority_personnel"],
  ["GovernmentOfficerAssignment", "lawEnforcementOfficer.model.ts", "RESTRICTED", "authority_personnel"],
  ["OfficerSupervisorRelationship", "lawEnforcementOfficer.model.ts", "RESTRICTED", "authority_personnel"],
  ["OfficerRoleGrant", "lawEnforcementOfficer.model.ts", "RESTRICTED", "authority_security"],
  ["OfficerBootstrapNonce", "lawEnforcementOfficer.model.ts", "RESTRICTED", "authority_security"],
  ["PoliceInvestigationCase", "policeInvestigationCase.model.ts", "RESTRICTED", "authority_cases"],
  ["PoliceInvestigationEvent", "policeInvestigationCase.model.ts", "RESTRICTED", "authority_cases"],
  ["DeviceEvidence", "deviceEvidence.model.ts", "RESTRICTED", "authority_evidence_metadata"],
  ["EvidenceCustodyEvent", "evidenceCustodyEvent.model.ts", "RESTRICTED", "authority_evidence_metadata"],
];
const rows = domains.map(([model, file, classification, targetDomain]) => {
  const source = path.join(backendRoot, "src/models", file);
  if (!fs.existsSync(source)) throw new Error(`Expected source model file missing: ${source}`);
  return {
    model, sourceFile: `backend/src/models/${file}`, classification, targetDomain,
    sourceConnection: "default Mongoose connection (verified source-level)",
    targetConnection: "authority data plane (not yet migrated)",
    status: "DISCOVERED_NOT_MIGRATED",
    sourceDocumentCount: null,
    targetDocumentCount: null,
    indexesReconciled: false,
    referencesReconciled: false,
    authorityApprovalReference: null,
  };
});
const output = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  mode: "SOURCE_INVENTORY_ONLY_NO_DATABASE_ACCESS",
  warning: "This manifest is not a production migration. No records were read, exported, imported or modified.",
  manifestId: crypto.randomUUID(),
  domains: rows,
};
const out = path.join(projectRoot, "docs/law-enforcement/sovereignty/AUTHORITY_MIGRATION_MANIFEST_TEMPLATE.json");
fs.writeFileSync(out, JSON.stringify(output, null, 2) + "\n");
console.log(`Wrote ${out}`);
console.log(`Domains inventoried: ${rows.length}`);
