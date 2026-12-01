# Mongo → PostgreSQL mapping

| Existing active model | PostgreSQL target |
|---|---|
| Organization | organizations |
| User identity/session context | users + organization_memberships |
| Entity | intelligence_entities |
| Relationship | entity_relationships |
| IntelligenceEvent | intelligence_events |
| RiskAssessment | risk_assessments |
| IntelligenceAlert | alerts |
| TelecomCompany | telecom_operators |
| SimCard | sims |
| NetworkActivity | telecom_records |
| CellTowerObservation | locations + telecom_records |
| SatellitePing | locations + device_location_observations |
| AuditLog | audit_events |
| Evidence | evidence |
| Evidence versions/custody | evidence_versions + evidence_custody_events |
| Cases | cases |
| Investigations | investigations |
| Reports | reports |
| Billing/subscription | subscription_plans + subscriptions + license_entitlements |

The mapping intentionally normalizes high-value relationships and retains provider-specific payloads in JSONB rather than reproducing Mongo document shape one-for-one.
