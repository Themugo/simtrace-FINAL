# Phase 3 — Search Orchestration

Added a fail-closed planning service. It requires a search created by the requester, a matching purpose/jurisdiction/authorization reference, a verified consent or legal basis assertion, matching case context and active participant capability grants. It creates one planned dispatch record per eligible participant and does not dispatch messages.

The service currently relies on upstream verified boolean/context assertions; it does not independently verify legal documents, consent revocation sources, authority case assignment, insurer policy records or operator legal review. Result correlation and authorized disclosure remain incomplete.

**Gate E: BLOCKED.** Integrate authoritative consent/legal/case verifiers, audit decisions, signed dispatch via Gate D, participant acceptance/rejection APIs, cancellation propagation and disclosure filtering.
