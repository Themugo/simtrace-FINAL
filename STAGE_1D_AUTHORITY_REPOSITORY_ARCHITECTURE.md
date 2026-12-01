# Authority Repository Architecture

Status: **DESIGN DEFINED — IMPLEMENTATION NOT COMPLETE**

The authority connection factory now has connection-owned transaction/session helpers and a health check. No operational repository layer is connected to it yet. Do not add placeholder repositories and call the cutover complete.

Required sequence: extract side-effect-free schemas; construct models only from the authority `Connection`; inject repositories into adoption, governance, officer, investigation, evidence, outbox and audit services; remove provider model imports from authority runtime; then prove provider/authority connection separation with live database tests.
