# Residual risk register

| Risk | Severity | Status / required action |
|---|---|---|
| Four legacy operational services still use global/provider models | Critical | Refactor actual exports and all callers to injected authority repositories |
| Six default Mongoose sessions across officer/investigation services | Critical | Replace with authority connection transaction runner and propagate sessions |
| Canonical resolver not wired to actual case intake | Critical | Implement authorized pre-case resolver and integrate all investigation operations |
| Seven global model registration files remain | High | Complete ownership inventory and connection-bound schema registration |
| MongoDB replica-set tests unavailable | High | Provision disposable replica set and execute transaction suite |
| Dependencies unavailable; npm ci timed out | High | Restore Node 20-compatible environment and install from lockfile |
| Semantic typecheck/build unavailable | High | Run backend/frontend checks after dependency restoration |
| 8 of 41 inherited scripts exit non-zero | High | Resolve architectural failures; satisfy staging prerequisites; correct TS loader invocation without weakening assertions |
| No live browser/staging certification | High | Provision staging endpoints and authenticated test identities |
| No independent security certification | High | Obtain independent reviewer after implementation |
| Government operational release | Critical gate | Remain disabled pending legal, institutional and operational authorization |
