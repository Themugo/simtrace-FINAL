# Kenya Telecom Provider Onboarding — SIMTRACE

## Research findings

| Provider | Public developer source | What public evidence supports | SIMTRACE subscriber/device-data entitlement |
|---|---|---|---|
| Safaricom | https://developer.safaricom.co.ke/apis | Daraja 3.0 API discovery and M-PESA/payment application integration, including sandbox app testing | Not established by the public portal reviewed |
| Airtel Africa / Airtel Kenya | https://developers.airtel.africa/login | Official portal requires selecting an operating company/country; Kenya is listed before proceeding to applications | Must be confirmed for each Kenya product; portal access does not establish subscriber-data access |
| Telkom Kenya | No verified public developer API source for the proposed SIMTRACE use case found in this pass | Direct partner engagement required | Not established |

## Kenyan legal and privacy research

- ODPC's Data Sharing Code describes routine sharing and exceptional one-off sharing. For routine sharing, it states that data controllers/processors should enter into data-sharing agreements, use written requests, define purpose, and inform data subjects while enabling rights: https://www.odpc.go.ke/wp-content/uploads/2025/03/FINAL-DATA-SHARING-CODE.pdf
- Section 43 of the Data Protection Act sets a 72-hour notification window for a data controller after becoming aware of a personal-data breach. A processor must notify the controller without delay and, where reasonably practicable, within 48 hours: https://odpc.go.ke/wp-content/uploads/2024/02/TheDataProtectionAct__No24of2019.pdf
- ODPC's breach portal distinguishes reporting by a controller from reporting by/on behalf of a processor: https://www.odpc.go.ke/report-a-data-breach/
- ODPC's data-subject rights page lists information, access, objection, correction, deletion of false/misleading data and representation for minors or persons who need an authorized representative: https://odpc.go.ke/rights-of-a-data-subject/

The implementation tracks the controller/processor role and a 72/48-hour regulatory target when that role is recorded. It does not make the legal role determination or submit a regulator notification automatically.

## Required provider evidence

For each provider/product, record:
1. Legal entity and authorized provider contact.
2. Exact API product name and official documentation version.
3. Country/operator coverage.
4. Commercial agreement and permitted use.
5. Data controller/processor roles and data-sharing terms.
6. Permitted request types and data fields.
7. Consent/lawful basis and regulatory requirements.
8. Sandbox credentials and callback signature specification.
9. Provider security assessment and rate limits.
10. Sandbox evidence, error mapping and reconciliation results.
11. Explicit production approval.

## Non-goals until provider proof exists

Do not claim or implement access to live subscriber location, call detail records, SMS content, SIM registration records, network signaling, SS7/Diameter data or SIM swap intelligence based only on a public payment API. No production credential or webhook secret is stored in source or the database; only secret-manager references are recorded.

## Implementation boundary

`backend/src/services/telecom/provider-adapter.ts` defines the provider-neutral contract. `UnconfiguredTelecomAdapter` returns `unsupported` and `offline` until a provider-specific adapter is implemented. The active webhook route rejects callbacks until the adapter's signature scheme is configured. This is intentional fail-closed behavior, not a completed provider integration.
