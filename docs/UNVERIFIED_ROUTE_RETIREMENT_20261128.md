# Unverified Prototype Route Retirement — 28 November 2026

## Why these routes were retired

A source audit found routes that displayed synthetic users, device identifiers, partner trust scores, national CEIR/SS7 connectivity, Interpol/police activity, live telemetry, cloud spend, marketplace transactions, ownership certificates, compliance scores or external certifications without a connected authoritative backend/provider. Some routes also posted fabricated chipset/radio/sensor values to API paths that were not mounted in the active backend.

Those pages could mislead customers, administrators, regulators or partners into believing SIMTRACE had external integrations, legal authority or certifications that had not been obtained. They have been redirected to current status or canonical workflow pages until their data sources and authorization contracts are implemented and verified.

## Retired routes and destinations

| Legacy route | Redirect destination | Reason |
|---|---|---|
| `/dpi-platform` | `/ecosystem` | Fabricated national CEIR, SS7 and cross-border node metrics |
| `/global-ecosystem` | `/ecosystem` | Fabricated Interpol/GSMA partner nodes, trust scores and active blacklist sharing |
| `/capabilities` | `/ecosystem` | Unsupported live SIM-swap, SS7 and CEIR capability claims |
| `/ai-assistant` | `/ai-center` | Fabricated carrier pings, GSMA indexing and device forensic evidence |
| `/developer` | `/ecosystem` | Demo CLI/API responses claiming successful CEIR lookups and blacklisting |
| `/marketplace` | `/pricing` | Synthetic sellers, product listings, trust badges and unconfigured government/carrier plans |
| `/blockchain-ledger` | `/admin/audit-logs` | Synthetic ledger entries and CEIR sync assertions |
| `/world` | `/ecosystem` | Fabricated global mesh, country coverage and certification scores |
| `/docs` | `/ecosystem` | Unverified SS7/CEIR operational manuals and example carrier commands |
| `/scp` | `/enterprise` | Synthetic sovereign tenants, device counts, revenue and carrier sync metrics |
| `/corporation` | `/enterprise` | Fabricated corporate divisions, revenue and national CEIR deployments |
| `/communications` | `/alerts` | Synthetic SS7 messages and false carrier delivery states |
| `/ecosystem-platform` | `/ecosystem` | Synthetic Interpol plugins, national CEIR records and telemetry sources |
| `/secp` | `/enterprise` | Synthetic SOC/SIEM incidents, customer contracts and revenue metrics |
| `/law-enforcement-compliance` | `/compliance` | Fabricated Interpol audit records, signed warrants and mTLS status |
| `/stos` | `/trust-platform` | Unverified SS7/Interpol blacklist actions and remote OS controls |
| `/device-dna` | `/devices` | Fake chipset/baseband/sensor values posted as hardware DNA evidence |
| `/telecom-analytics` | `/ecosystem` | Client queried an unmounted legacy analytics route and claimed live fraud/SIM-swap analytics |
| `/geoint` | `/location` | In-memory simulated device route, carrier tower and handover data |
| `/operations` | `/admin` | Synthetic command center, fake support ticket responses and false app-store download actions |
| `/operations/live` | `/alerts` | Generated fake device pings, SIM swaps, impossible travel and active-device metrics |
| `/operations/map` | `/location` | In-memory digital twin, carrier tower and device-location simulation |
| `/dashboard` | `/admin` or `/devices` | Old dashboard rendered a synthetic operations room; now routes by authenticated role to canonical workspace |
| `/cases/[id]/reports` | `/recovery` | In-memory report builder contained a synthetic approved report and fabricated inspector identity |

## Re-enablement conditions

A route may be restored only after:

1. A real backend route and persisted data model exist and are mounted in the active API router.
2. Provider identity, API contract, onboarding and entitlements are verified.
3. Tenant authorization, consent, purpose, legal authority and audit controls are implemented.
4. UI data is sourced from the canonical backend and clearly distinguishes provider accepted, delivered, verified and pending states.
5. Tests run against the actual sandbox or staging provider and preserve evidence.
6. Legal, privacy, finance and security approvals are recorded where relevant.

This is a temporary safety restriction, not a claim that the planned capabilities are impossible. The ecosystem status page records the current integration state without fabricated operational metrics.
