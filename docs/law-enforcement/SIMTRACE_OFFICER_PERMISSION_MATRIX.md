# Officer Permission Matrix

| Capability | Required grant | Scope rule |
|---|---|---|
| Invite officer | NATIONAL_COMMAND_ADMIN / REGIONAL_ADMIN / COUNTY_ADMIN / STATION_COMMANDER | Must include target unit |
| Verify identity | IDENTITY_VERIFIER / NATIONAL_COMMAND_ADMIN | Must include invitation unit; independent reviewer required |
| Submit appointment | NATIONAL_COMMAND_ADMIN / REGIONAL_ADMIN / COUNTY_ADMIN | Must include officer's invitation unit |
| Approve appointment | APPOINTMENT_APPROVER / NATIONAL_COMMAND_ADMIN | Must include officer's invitation unit; cannot be submitter |
| Submit assignment | Command administrator | Must include destination unit |
| Approve assignment | ASSIGNMENT_APPROVER / NATIONAL_COMMAND_ADMIN / REGIONAL_ADMIN | Must include destination unit; cannot be submitter |
| Supervisor relationship | Command administrator | Must include relationship unit |
| View scoped officers | Command administrator / supervisor | Must include queried unit |
| Suspend officer | National/regional/county command admin | Must be constrained to delegated target scope |
| Revoke officer | NATIONAL_COMMAND_ADMIN | Government authority scope |

Grants are read from persisted records with effective dates on every request. Generic `law_enforcement` user role is not accepted as proof of appointment or permission. Role grant provisioning is intentionally not exposed as a normal self-service API.
