# SIMTRACE Institutional & Telecom Integration Research

**Research date:** 28 November 2026  
**Initial jurisdiction:** Kenya  
**Status:** Public-source review only; no provider onboarding, contract, sandbox credential or production approval was supplied.

## Provider findings

### Safaricom Kenya

The official Safaricom Developers Portal identifies Daraja 3.0 as a platform for Safaricom and M-PESA APIs and describes payment integration and sandbox application testing. The public portal reviewed does not establish a SIMTRACE entitlement to subscriber location, call/SMS content, SIM-registration records or general subscriber identity disclosure.

**Implementation classification:** documented developer platform; payment-oriented capabilities visible; any separate identity, SIM/device or subscriber-data product requires direct product confirmation, commercial agreement and lawful authorization. Do not treat Daraja credentials as telecom subscriber-data credentials.

Official source: https://developer.safaricom.co.ke/apis

### Airtel Kenya / Airtel Africa

Airtel Africa's official developer portal is country-aware and exposes a country selection that includes Kenya. Airtel's developer onboarding material describes selecting API products, registering an application, testing and completing legal compliance/onboarding before go-live. Publicly indexed materials confirm a developer onboarding channel, but the accessible public pages reviewed do not prove that a Kenya-specific SIM/device verification or subscriber-location product is available to SIMTRACE.

**Implementation classification:** developer portal and product-onboarding pathway documented; Kenya product catalogue, commercial entitlement and requested telecom data capabilities require authenticated portal review and direct Airtel confirmation. No live adapter is enabled.

Official sources: https://developers.airtel.africa/developer and https://airtel.africa/

### Telkom Kenya

A public Telkom API portal surfaced in research is explicitly branded **Telkom SA SOC Limited**. It must not be treated as evidence of an API product or partner programme for Telkom Kenya. No authoritative Telkom Kenya developer documentation establishing SIMTRACE-compatible subscriber/device APIs was verified in this review.

**Implementation classification:** Kenya capability not verified; direct Telkom Kenya partnership and product confirmation required. No adapter or production connection is claimed.

Public portal reviewed (South Africa; not evidence for Kenya): https://telkomsasoclimited.mashery.com/home

## Legal and privacy baseline

The Kenya Data Protection Act, 2019 establishes data-subject rights and controller/processor obligations. Relevant areas for product counsel include registration of controllers/processors (Part III), principles and obligations (Part IV), lawful processing and consent, children, retention, privacy by design, breach notification, and cross-border transfers (Parts IV–VI). This engineering implementation records legal-authority evidence and review decisions but does not determine legal validity or substitute for counsel.

The Office of the Data Protection Commissioner publishes the Act and related 2021 regulations on its regulatory framework page. The precise applicability, lawful basis, retention periods, controller/processor roles, child-related requirements and notification deadlines must be confirmed by qualified Kenyan counsel and the responsible data-protection officer before production use.

Sources:
- https://new.kenyalaw.org/akn/ke/act/2019/24/eng@2022-12-31/source.pdf
- https://www.odpc.go.ke/data-protection-laws-kenya/index.html

## Engineering consequence

1. Keep provider records in `not_started` until SIMTRACE has evidence of provider engagement.
2. Keep provider-specific adapters unregistered until actual API documentation, credentials, signature rules and contractual scope are verified.
3. Keep all telecom webhook callbacks rejected until a provider-specific signature verifier and replay protection are implemented and tested.
4. Keep production activation blocked unless a verified telecom institution, active telecom integration agreement, product approval evidence, independent super-admin approval and a certified provider adapter all exist.
5. Never infer location, call/SMS or SIM-registration access from a payment API or from a public developer portal alone.
