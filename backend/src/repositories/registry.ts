import { OrganizationRepositoryPg } from "./domains/organization.repository.js";
import { UserRepositoryPg } from "./domains/user.repository.js";
import { RoleRepositoryPg } from "./domains/role.repository.js";
import { CaseRepositoryPg } from "./domains/case.repository.js";
import { EvidenceRepositoryPg } from "./domains/evidence.repository.js";
import { DeviceRepositoryPg } from "./domains/device.repository.js";
import { SimRepositoryPg } from "./domains/sim.repository.js";
import { TelecomRepositoryPg } from "./domains/telecom.repository.js";
import { LocationRepositoryPg } from "./domains/location.repository.js";
import { AlertRepositoryPg } from "./domains/alert.repository.js";
import { InvestigationRepositoryPg } from "./domains/investigation.repository.js";
import { ReportRepositoryPg } from "./domains/report.repository.js";
import { SubscriptionRepositoryPg } from "./domains/subscription.repository.js";
import { AuditRepositoryPg } from "./domains/audit.repository.js";
import { IntelligenceRepositoryPg } from "./domains/intelligence.repository.js";
import { PlatformRepositoryPg } from "./domains/platform.repository.js";
import { WorkflowRepositoryPg } from "./domains/workflow.repository.js";

export const repositories = Object.freeze({
 organization: new OrganizationRepositoryPg(), user: new UserRepositoryPg(), role: new RoleRepositoryPg(), case: new CaseRepositoryPg(), evidence: new EvidenceRepositoryPg(), device: new DeviceRepositoryPg(), sim: new SimRepositoryPg(), telecom: new TelecomRepositoryPg(), location: new LocationRepositoryPg(), alert: new AlertRepositoryPg(), investigation: new InvestigationRepositoryPg(), report: new ReportRepositoryPg(), subscription: new SubscriptionRepositoryPg(), audit: new AuditRepositoryPg(), intelligence: new IntelligenceRepositoryPg(), platform: new PlatformRepositoryPg(), workflow: new WorkflowRepositoryPg(),
});
export type RepositoryRegistry = typeof repositories;
