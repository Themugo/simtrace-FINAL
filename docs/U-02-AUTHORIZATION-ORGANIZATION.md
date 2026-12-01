# U-02.4 Authorization / Organization Hardening

**Status:** Implemented for the unified platform boundary; broader authorization convergence remains in U-02.

## Unified platform routes

`/platform/modules` now requires authenticated identity.

`/platform/workspace` now explicitly requires:

1. authenticated Supabase identity,
2. active organization membership,
3. organization context derived by `requireOrganization`,
4. workspace retrieval using that server-derived organization ID.

Client-supplied `organizationId` is not accepted by this route.

## Remaining convergence work

The broader platform still needs the full policy chain:

`Identity -> Organization -> Relationship -> Role -> Permission -> Entitlement -> Purpose -> Sensitivity -> Consent/Authorization -> Policy -> Audit`

This remains a required U-02 hardening target before U-03.
