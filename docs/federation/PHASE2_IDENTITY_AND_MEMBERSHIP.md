# Phase 2 identity and membership

Implemented account-bound device-owner participant provisioning at `/api/federation/participants/me`, active owner membership bootstrap, and membership persistence with participant/user uniqueness and lifecycle states. Owner participant creation is self-scoped. Institutional participant onboarding and staff invitation/acceptance/approval workflows are not complete; institutional participants remain an external approval dependency. Do not interpret the membership model alone as a complete multi-tenant IAM system.
