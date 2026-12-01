# SIMTRACE Database Architecture

## Active database runtime

The active modular backend uses Mongoose. `backend/src/server.ts` calls `connectDatabase()` from `backend/src/config/database.ts`; that function calls `mongoose.connect()` using the normalized `DATABASE_URL`/`MONGO_URI` configuration. No PostgreSQL client or PostgreSQL schema layer is used by this active runtime.

## Model generations found

- `backend/db/index.ts`: **102** distinct `mongoose.model()` declarations in a large legacy central schema file.
- `backend/models/`: **20** separate legacy model source files.
- `backend/src/models/`: **14** modular model files.

These counts describe source declarations/files, not distinct production collections. Names may overlap and collection mappings may differ. A duplicate declaration is not automatically a duplicate collection.

## Ownership decision

The modular backend's active controllers/services import models from `backend/src/models/`; the legacy route layer imports the legacy `backend/db/index.ts` and related `backend/models/` files. Therefore the active runtime and legacy route generation currently have separate model ownership paths. The migration target is a domain-owned model registry under `backend/src/models/`, but no mass schema move is authorized until field-level compatibility, collection names, indexes, refs, middleware, virtuals and existing data are compared.

## Preservation rules

- Do not drop collections or rename collections in Phase 0.
- Do not replace an existing model with a same-named schema without a field/index diff.
- Preserve existing data and references.
- Require a backward-compatible migration and rollback plan for any schema move.
- Record collection names explicitly before consolidating model files.

## Model source registry

| Model name / inferred file name | Source file | Generation | Usage status |
| --- | --- | --- | --- |
| User | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Device | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Ping | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| TheftReport | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Alert | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Plan | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Subscription | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Payment | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Ad | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Partner | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| AdEvent | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PasswordReset | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| EmailVerification | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| TrackingEvent | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DeviceSession | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DeviceLocation | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Organization | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| OrganizationMember | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| OrganizationRole | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Team | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| TeamMember | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| OrganizationInvite | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| NotificationPreferences | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| AuditLog | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| LawEnforcementCase | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| InsurancePolicy | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| InsuranceClaim | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| BlockchainLedger | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| CrossBorderRequest | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| RecoveryAgent | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| RecoveryCase | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DeviceDna | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| FinancialProjection | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| AdCampaign | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| GdprRequest | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DataResidency | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DeviceLock | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DeviceTransfer | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| LawEnforcementAgency | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PoliceStation | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PoliceRole | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PoliceHierarchy | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| LawEnforcementDashboard | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| MissingPersonRule | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PoliceUserAssignment | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| RecoveryWorkflow | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| NationwideAlert | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| CooperationAlert | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| SeniorConfirmation | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PoliceReport | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| CourtCase | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| InterpolCase | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| CaseTransfer | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DataAccessControl | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| EncryptedData | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Admin | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| SuperAdmin | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| AdminDashboard | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| AdminRolePermission | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| OfficialEmail | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| SecurityOtp | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| SuperAdminDashboard | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DashboardAccessLog | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| MinisterDashboard | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| NetworkChangeRequest | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PasswordResetRequest | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PoliceGeneralDashboard | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| StationAdminDashboard | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| UserDashboard | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Guardian | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| ParentChild | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PanicMode | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| NearbyDeviceDetection | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| SelfieCapture | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| ThiefReport | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| AnomalyDetection | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| RiskPrediction | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| AgencyConfig | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| CountryConfig | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DeviceFleet | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| DeviceRegistration | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PartnerListing | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PayPalPayment | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PolicyRule | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| PublicApiKey | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| RecoveryReward | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| RegulatoryBlock | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| RepairRecord | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| RepairShop | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Reseller | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| SellerReseller | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| WebhookDeliveryLog | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| WebhookSubscription | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| WhiteLabelInstance | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| CurrencyRate | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| ProcessedWebhookEvent | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| TelecomCompany | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| TelecomDashboard | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| SimCardTracking | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| NetworkActivity | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| CellTower | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| SatellitePing | backend/db/index.ts | Legacy central registry | Active modular runtime usage not established |
| Admin | backend/models/Admin.ts | Legacy model file | Consumer and collection ownership to verify |
| Ad | backend/models/Ads.ts | Legacy model file | Consumer and collection ownership to verify |
| AuditLog | backend/models/Audit.ts | Legacy model file | Consumer and collection ownership to verify |
| Plan | backend/models/Billing.ts | Legacy model file | Consumer and collection ownership to verify |
| BlockchainLedger | backend/models/Blockchain.ts | Legacy model file | Consumer and collection ownership to verify |
| AgencyConfig | backend/models/Business.ts | Legacy model file | Consumer and collection ownership to verify |
| GdprRequest | backend/models/Compliance.ts | Legacy model file | Consumer and collection ownership to verify |
| Device | backend/models/Device.ts | Legacy model file | Consumer and collection ownership to verify |
| FinancialProjection | backend/models/Finance.ts | Legacy model file | Consumer and collection ownership to verify |
| InsurancePolicy | backend/models/Insurance.ts | Legacy model file | Consumer and collection ownership to verify |
| LawEnforcementCase | backend/models/LawEnforcement.ts | Legacy model file | Consumer and collection ownership to verify |
| Organization | backend/models/Organization.ts | Legacy model file | Consumer and collection ownership to verify |
| Partner | backend/models/Partner.ts | Legacy model file | Consumer and collection ownership to verify |
| PricingConfig | backend/models/PricingConfig.ts | Legacy model file | Consumer and collection ownership to verify |
| RecoveryAgent | backend/models/Recovery.ts | Legacy model file | Consumer and collection ownership to verify |
| DeviceLock | backend/models/Security.ts | Legacy model file | Consumer and collection ownership to verify |
| TelecomCompany | backend/models/Telecom.ts | Legacy model file | Consumer and collection ownership to verify |
| Ping | backend/models/Tracking.ts | Legacy model file | Consumer and collection ownership to verify |
| User | backend/models/User.ts | Legacy model file | Consumer and collection ownership to verify |
| WebhookDeliveryLog | backend/models/Webhook.ts | Legacy model file | Consumer and collection ownership to verify |
| AIModelLog | backend/src/models/aiModelLog.model.ts | Modular model | Imported by active modules where referenced |
| AIReview | backend/src/models/aiReview.model.ts | Modular model | Imported by active modules where referenced |
| Anomaly | backend/src/models/anomaly.model.ts | Modular model | Imported by active modules where referenced |
| AuditLog | backend/src/models/auditLog.model.ts | Modular model | Imported by active modules where referenced |
| Entity | backend/src/models/entity.model.ts | Modular model | Imported by active modules where referenced |
| IntelligenceAlert | backend/src/models/intelligenceAlert.model.ts | Modular model | Imported by active modules where referenced |
| IntelligenceEvent | backend/src/models/intelligenceEvent.model.ts | Modular model | Imported by active modules where referenced |
| Notification | backend/src/models/notification.model.ts | Modular model | Imported by active modules where referenced |
| Recommendation | backend/src/models/recommendation.model.ts | Modular model | Imported by active modules where referenced |
| Relationship | backend/src/models/relationship.model.ts | Modular model | Imported by active modules where referenced |
| RiskAssessment | backend/src/models/riskAssessment.model.ts | Modular model | Imported by active modules where referenced |
| SystemEvent | backend/src/models/systemEvent.model.ts | Modular model | Imported by active modules where referenced |
| UserPresence | backend/src/models/userPresence.model.ts | Modular model | Imported by active modules where referenced |
| UserSession | backend/src/models/userSession.model.ts | Modular model | Imported by active modules where referenced |
