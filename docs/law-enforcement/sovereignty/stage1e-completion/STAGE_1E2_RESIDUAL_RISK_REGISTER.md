# Residual Risk Register

| Risk | Severity | Status | Required closure |
|---|---|---|---|
| Legacy adoption/hierarchy/officer services still use global models | Critical | Open | Refactor active service functions and routes to injected repositories |
| Investigation service imports provider Device/LostDeviceReport | Critical | Open | Replace active lookup/create/read paths with authorized resolver |
| Default Mongoose sessions remain in officer/investigation services | Critical | Open | Inject authority transaction runner and sessions |
| Canonical resolver adapter not connected to provider source | Critical | Open | Implement authenticated source adapter and test revocation/freshness |
| Mixed provider/institutional partnership models | High | Open | Complete ownership and reference analysis before migration |
| Evidence/custody/audit/outbox models not cut over | High | Deferred | Stage 1F/1G/1H |
| MongoDB replica-set tests unavailable | High | Blocked | Provision isolated replica set |
| Typecheck/build unavailable | High | Blocked | Restore exact dependencies and execute build/test suite |
| Independent review and authority approval | Critical | Pending | External reviewer and formal authority authorization |
