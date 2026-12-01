# Route Separation Register

Removed `/institutional` and `/law-enforcement` mounts and their imports from the provider route registry. Added a separate authority router with a 503 readiness endpoint only. No institutional operational endpoints are mounted in the authority app yet. Existing route modules remain in source for controlled future migration.
