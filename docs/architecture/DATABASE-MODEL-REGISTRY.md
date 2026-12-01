# SIMTRACE Database Model Registry

## Active modular model inventory

The current modular backend imports models from `backend/src/models/`. The registry below extracts model names, source files, logical ID/reference fields and explicit index declarations from source. Collection names are marked as Mongoose defaults unless explicitly configured; no live database query was available to verify actual collection names.

| Model | Source | Collection mapping | Logical relationship fields | Explicit indexes | Usage |
| --- | --- | --- | --- | --- | --- |
| AIModelLog | backend/src/models/aiModelLog.model.ts | Mongoose default (not runtime-verified) | No explicit ID reference fields found | modelName, createdAt | Active modular model source |
| AIReview | backend/src/models/aiReview.model.ts | Mongoose default (not runtime-verified) | alertId, reviewerId | alertId, reviewerId, decision, createdAt | Active modular model source |
| Anomaly | backend/src/models/anomaly.model.ts | Mongoose default (not runtime-verified) | entityId | entityId, type, severity, detectedAt | Active modular model source |
| AuditLog | backend/src/models/auditLog.model.ts | Mongoose default (not runtime-verified) | userId, resourceId | userId, action, resource, createdAt | Active modular model source |
| Entity | backend/src/models/entity.model.ts | Mongoose default (not runtime-verified) | organizationId, externalId | organizationId, entityType, externalId, riskScore, status, { entityType: 1, externalId: 1 } | Active modular model source |
| IntelligenceAlert | backend/src/models/intelligenceAlert.model.ts | Mongoose default (not runtime-verified) | organizationId, entityId | organizationId, entityId, alertType, priority, riskScore, status, createdAt | Active modular model source |
| IntelligenceEvent | backend/src/models/intelligenceEvent.model.ts | Mongoose default (not runtime-verified) | entityId | entityId, eventType, source, timestamp, severity | Active modular model source |
| Notification | backend/src/models/notification.model.ts | Mongoose default (not runtime-verified) | userId, organizationId | userId, organizationId, type, priority, read, createdAt | Active modular model source |
| Recommendation | backend/src/models/recommendation.model.ts | Mongoose default (not runtime-verified) | entityId | entityId, priority, generatedAt | Active modular model source |
| Relationship | backend/src/models/relationship.model.ts | Mongoose default (not runtime-verified) | sourceEntityId, targetEntityId | sourceEntityId, targetEntityId, relationshipType, createdAt, { sourceEntityId: 1, targetEntityId: 1, relationshipType: 1 } | Active modular model source |
| RiskAssessment | backend/src/models/riskAssessment.model.ts | Mongoose default (not runtime-verified) | entityId | entityId, score, level, createdAt | Active modular model source |
| SystemEvent | backend/src/models/systemEvent.model.ts | Mongoose default (not runtime-verified) | No explicit ID reference fields found | eventType, source, severity, createdAt | Active modular model source |
| UserPresence | backend/src/models/userPresence.model.ts | Mongoose default (not runtime-verified) | userId, socketId | userId, socketId, status | Active modular model source |
| UserSession | backend/src/models/userSession.model.ts | Mongoose default (not runtime-verified) | userId | userId, tokenHash | Active modular model source |

## Legacy model files

These files are retained because legacy route modules still depend on the legacy data generation. They are not imported by the active modular router. Collection names, refs, indexes and actual consumers require a schema diff before migration.

| Model / inferred name | Source | Collection mapping | Relationships / indexes | Ownership |
| --- | --- | --- | --- | --- |
| Admin | backend/models/Admin.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| Ad | backend/models/Ads.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| AuditLog | backend/models/Audit.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| Plan | backend/models/Billing.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| BlockchainLedger | backend/models/Blockchain.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| AgencyConfig | backend/models/Business.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| GdprRequest | backend/models/Compliance.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| Device | backend/models/Device.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| FinancialProjection | backend/models/Finance.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| InsurancePolicy | backend/models/Insurance.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| LawEnforcementCase | backend/models/LawEnforcement.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| Organization | backend/models/Organization.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| Partner | backend/models/Partner.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| PricingConfig | backend/models/PricingConfig.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| RecoveryAgent | backend/models/Recovery.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| DeviceLock | backend/models/Security.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| TelecomCompany | backend/models/Telecom.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| Ping | backend/models/Tracking.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| User | backend/models/User.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |
| WebhookDeliveryLog | backend/models/Webhook.ts | Implicit/explicit collection not yet reconciled | Schema refs/indexes require schema diff | Legacy route/model generation |

## Legacy central registry

`backend/db/index.ts` contains **102 distinct `mongoose.model()` declarations. It is a legacy central schema registry. The model names are listed here; collection names, fields, refs and indexes are not inferred where the source did not provide an explicit declaration.

- `Ad` — `backend/db/index.ts`; collection and schema equivalence pending.
- `AdCampaign` — `backend/db/index.ts`; collection and schema equivalence pending.
- `AdEvent` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Admin` — `backend/db/index.ts`; collection and schema equivalence pending.
- `AdminDashboard` — `backend/db/index.ts`; collection and schema equivalence pending.
- `AdminRolePermission` — `backend/db/index.ts`; collection and schema equivalence pending.
- `AgencyConfig` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Alert` — `backend/db/index.ts`; collection and schema equivalence pending.
- `AnomalyDetection` — `backend/db/index.ts`; collection and schema equivalence pending.
- `AuditLog` — `backend/db/index.ts`; collection and schema equivalence pending.
- `BlockchainLedger` — `backend/db/index.ts`; collection and schema equivalence pending.
- `CaseTransfer` — `backend/db/index.ts`; collection and schema equivalence pending.
- `CellTower` — `backend/db/index.ts`; collection and schema equivalence pending.
- `CooperationAlert` — `backend/db/index.ts`; collection and schema equivalence pending.
- `CountryConfig` — `backend/db/index.ts`; collection and schema equivalence pending.
- `CourtCase` — `backend/db/index.ts`; collection and schema equivalence pending.
- `CrossBorderRequest` — `backend/db/index.ts`; collection and schema equivalence pending.
- `CurrencyRate` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DashboardAccessLog` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DataAccessControl` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DataResidency` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Device` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DeviceDna` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DeviceFleet` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DeviceLocation` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DeviceLock` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DeviceRegistration` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DeviceSession` — `backend/db/index.ts`; collection and schema equivalence pending.
- `DeviceTransfer` — `backend/db/index.ts`; collection and schema equivalence pending.
- `EmailVerification` — `backend/db/index.ts`; collection and schema equivalence pending.
- `EncryptedData` — `backend/db/index.ts`; collection and schema equivalence pending.
- `FinancialProjection` — `backend/db/index.ts`; collection and schema equivalence pending.
- `GdprRequest` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Guardian` — `backend/db/index.ts`; collection and schema equivalence pending.
- `InsuranceClaim` — `backend/db/index.ts`; collection and schema equivalence pending.
- `InsurancePolicy` — `backend/db/index.ts`; collection and schema equivalence pending.
- `InterpolCase` — `backend/db/index.ts`; collection and schema equivalence pending.
- `LawEnforcementAgency` — `backend/db/index.ts`; collection and schema equivalence pending.
- `LawEnforcementCase` — `backend/db/index.ts`; collection and schema equivalence pending.
- `LawEnforcementDashboard` — `backend/db/index.ts`; collection and schema equivalence pending.
- `MinisterDashboard` — `backend/db/index.ts`; collection and schema equivalence pending.
- `MissingPersonRule` — `backend/db/index.ts`; collection and schema equivalence pending.
- `NationwideAlert` — `backend/db/index.ts`; collection and schema equivalence pending.
- `NearbyDeviceDetection` — `backend/db/index.ts`; collection and schema equivalence pending.
- `NetworkActivity` — `backend/db/index.ts`; collection and schema equivalence pending.
- `NetworkChangeRequest` — `backend/db/index.ts`; collection and schema equivalence pending.
- `NotificationPreferences` — `backend/db/index.ts`; collection and schema equivalence pending.
- `OfficialEmail` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Organization` — `backend/db/index.ts`; collection and schema equivalence pending.
- `OrganizationInvite` — `backend/db/index.ts`; collection and schema equivalence pending.
- `OrganizationMember` — `backend/db/index.ts`; collection and schema equivalence pending.
- `OrganizationRole` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PanicMode` — `backend/db/index.ts`; collection and schema equivalence pending.
- `ParentChild` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Partner` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PartnerListing` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PasswordReset` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PasswordResetRequest` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PayPalPayment` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Payment` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Ping` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Plan` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PoliceGeneralDashboard` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PoliceHierarchy` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PoliceReport` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PoliceRole` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PoliceStation` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PoliceUserAssignment` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PolicyRule` — `backend/db/index.ts`; collection and schema equivalence pending.
- `ProcessedWebhookEvent` — `backend/db/index.ts`; collection and schema equivalence pending.
- `PublicApiKey` — `backend/db/index.ts`; collection and schema equivalence pending.
- `RecoveryAgent` — `backend/db/index.ts`; collection and schema equivalence pending.
- `RecoveryCase` — `backend/db/index.ts`; collection and schema equivalence pending.
- `RecoveryReward` — `backend/db/index.ts`; collection and schema equivalence pending.
- `RecoveryWorkflow` — `backend/db/index.ts`; collection and schema equivalence pending.
- `RegulatoryBlock` — `backend/db/index.ts`; collection and schema equivalence pending.
- `RepairRecord` — `backend/db/index.ts`; collection and schema equivalence pending.
- `RepairShop` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Reseller` — `backend/db/index.ts`; collection and schema equivalence pending.
- `RiskPrediction` — `backend/db/index.ts`; collection and schema equivalence pending.
- `SatellitePing` — `backend/db/index.ts`; collection and schema equivalence pending.
- `SecurityOtp` — `backend/db/index.ts`; collection and schema equivalence pending.
- `SelfieCapture` — `backend/db/index.ts`; collection and schema equivalence pending.
- `SellerReseller` — `backend/db/index.ts`; collection and schema equivalence pending.
- `SeniorConfirmation` — `backend/db/index.ts`; collection and schema equivalence pending.
- `SimCardTracking` — `backend/db/index.ts`; collection and schema equivalence pending.
- `StationAdminDashboard` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Subscription` — `backend/db/index.ts`; collection and schema equivalence pending.
- `SuperAdmin` — `backend/db/index.ts`; collection and schema equivalence pending.
- `SuperAdminDashboard` — `backend/db/index.ts`; collection and schema equivalence pending.
- `Team` — `backend/db/index.ts`; collection and schema equivalence pending.
- `TeamMember` — `backend/db/index.ts`; collection and schema equivalence pending.
- `TelecomCompany` — `backend/db/index.ts`; collection and schema equivalence pending.
- `TelecomDashboard` — `backend/db/index.ts`; collection and schema equivalence pending.
- `TheftReport` — `backend/db/index.ts`; collection and schema equivalence pending.
- `ThiefReport` — `backend/db/index.ts`; collection and schema equivalence pending.
- `TrackingEvent` — `backend/db/index.ts`; collection and schema equivalence pending.
- `User` — `backend/db/index.ts`; collection and schema equivalence pending.
- `UserDashboard` — `backend/db/index.ts`; collection and schema equivalence pending.
- `WebhookDeliveryLog` — `backend/db/index.ts`; collection and schema equivalence pending.
- `WebhookSubscription` — `backend/db/index.ts`; collection and schema equivalence pending.
- `WhiteLabelInstance` — `backend/db/index.ts`; collection and schema equivalence pending.

## Ownership and migration policy

- Active modular API controllers/services own the `backend/src/models/` model files.
- Legacy route modules own their dependencies on `backend/db/index.ts` and `backend/models/`.
- A model with the same name in two generations is not assumed to map to the same collection.
- Before moving a legacy model, compare schema paths, required/default values, enums, timestamps, virtuals, middleware, indexes, refs, collection names and data samples.
- No collection rename, drop or destructive migration is authorized in Phase 0.
- Every migration requires backup evidence, a backward-compatible rollout and rollback procedure.


## Active institutional integration models

Source: `backend/src/models/institutional.model.ts`; registered by the active `/api/institutional` router.

| Model | Purpose |
|---|---|
| `InstitutionalPartner` | Institution identity, jurisdiction, verification and operational status |
| `InstitutionalMember` | Institution staff membership, invitation acceptance, roles and permissions |
| `InstitutionalAgreement` | Versioned agreement lifecycle, signatures, dates, purposes and status |
| `InstitutionalScopeGrant` | Agreement-backed capability, field allowlist, usage limit and validity |
| `InstitutionalAuthorization` | Subject-bound authorization, basis, scope, expiry and revocation |
| `InstitutionalLegalAuthority` | Target- and scope-bound legal/guardian/emergency evidence with independent review |
| `InstitutionalAccessRequest` | Draft-to-disclosure request lifecycle, review and execution history |
| `TelecomProviderIntegration` | Provider onboarding, approved products, environment references and activation evidence |
| `InstitutionalEvidence` | Private evidence metadata, integrity, malware scan and retention state |
| `InstitutionalComplianceCase` | Privacy/data-subject cases and security incident handling |
| `InstitutionalAuditEvent` | Institutional domain audit events |

These models are separate from the legacy `Organization`, `Partner`, `TelecomCompany` and related records in `backend/db/index.ts`. They are not aliases or collection migrations. The current active institutional workflow does not silently merge legacy organization data. Any future consolidation requires schema and ownership reconciliation, data mapping, backups and an explicit migration plan.


## AI intelligence governance models (Phase AI)

Source: `backend/src/models/aiExecution.model.ts` and `backend/src/models/aiExecutionReview.model.ts`; used by `/api/ai-intelligence`.

| Model | Collection | Purpose | Key controls |
|---|---|---|---|
| `AIExecutionModel` | `ai_executions` | Persisted capability request, source references, structured observations, validation state, risk, review state, limitations and disposition | Requester and optional organisation scope; capability enums; source references; bounded output; idempotency index; no raw evidence blobs |
| `AIExecutionReviewModel` | `ai_execution_reviews` | Append-only human decision record | Separate reviewer/requester IDs; immutable creation timestamp; original output SHA-256; organisation scope; no in-place rewriting of AI output |

Collections and indexes are created by `backend/scripts/migrate-ai-intelligence.ts` using non-destructive `createCollection`/`syncIndexes` for these new collections only. Migration has not been executed against a live database in this environment.
