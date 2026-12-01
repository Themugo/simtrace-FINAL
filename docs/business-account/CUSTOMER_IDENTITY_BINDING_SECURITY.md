# Customer identity binding security

**Status: OPEN RELEASE GATE.**

A phone number/email typed by a business employee is not proof that the customer controls that channel. Existing SIMTRACE account authentication and OTP routes exist, but this checkpoint does not establish a trusted relationship between an authenticated account and an organization-scoped business customer.

Required next implementation: customer-initiated verification, verified channel ownership, account/customer binding with provenance, revocation/re-verification, rate/attempt limits, generic responses, audit records and a two-customer isolation test suite. No staff-controlled identity binding is permitted.
