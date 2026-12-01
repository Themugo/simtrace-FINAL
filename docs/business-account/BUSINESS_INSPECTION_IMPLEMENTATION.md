# Business inspection implementation

Existing persisted inspection create/list/detail/verify/complete lifecycle reused. Verification checks SIMTRACE internal Device and lost-device incident records. Results distinguish no adverse internal record, lost/stolen, suspicious, disputed, restricted, incomplete and unavailable states. Idempotency and usage accounting remain in the existing service. Branch-scoped inspection list reads now apply server-side branch filtering.
