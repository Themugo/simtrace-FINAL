# Phase 2 search orchestration

Implemented authenticated owner search creation only for a currently verified device owned by the requesting account; optional recovery-case reference is checked against the same owner/device. Searches are persisted as `pending_review` with expiry and can be listed by their requesting participant.

**Critical blocker:** authorization grant evaluation is not yet wired into search creation; participant discovery, dispatch, acceptance/rejection, correlation of observations, case assignment enforcement for authority searches, notification delivery and cancellation/closure lifecycle are not implemented. The API explicitly states that no participant has been queried. No detection result can automatically mark a device found or recovered.
