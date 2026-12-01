# Authority Application Composition

Status: PARTIAL

`authorityDependencies.ts` now exposes a factory for the injected operational service composition when a canonical resolver is supplied. It retains the authority connection, model registry, repository registry and authority transaction manager.

The authority server still deliberately validates the persistence graph, closes the connection and refuses to listen. No operational routes or workers were activated. This is intentional because existing legacy services and shared evidence/audit/notification modules have not completed cutover.
