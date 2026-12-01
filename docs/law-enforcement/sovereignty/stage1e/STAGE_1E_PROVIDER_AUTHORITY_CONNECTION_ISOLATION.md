# Provider/authority connection isolation

**Status: PARTIALLY IMPLEMENTED.**

The authority persistence composition requires an already-connected authority `Connection`; model registration is connection-scoped. `authority.server.ts` connects through the dedicated authority connection factory, compiles the 12-model authority registry, constructs repositories, closes the connection, and then deliberately refuses to listen. `autoIndex: false` prevents implicit index creation at connection startup.

The provider runtime still has legacy compatibility model wrappers in source. The provider route registry excludes operational law-enforcement routes, but this does not establish infrastructure-level isolation. No actual provider deployment identity, firewall, database role, DNS or private endpoint denial test was run. Authority operational access remains disabled.

