# SIMTRACE Child Safety and Guardian Controls Review

**Status:** SOURCE-LEVEL REVIEW; RUNTIME AND PROFESSIONAL REVIEW PENDING

## Controls observed

- Guardian/dependent relationships are explicit records rather than inferred from device ownership alone.
- Family safety flows include guardian review states and authorization scope.
- Background location requires explicit opt-in, consent ID and background scope.
- Mobile onboarding describes location and device permissions rather than silently activating collection.
- Location grants include explicit actor, reason and history records.
- Location access is designed to be revocable and time-bounded.
- AI analysis remains advisory and cannot independently authorize location collection or evidence access.

## Required independent checks

1. Verify guardian identity and legal authority before dependent location or evidence access.
2. Test contested, expired, revoked and transferred guardian relationships.
3. Test dependent age transitions and age-appropriate consent/notice.
4. Test that a guardian cannot access unrelated categories or purposes by virtue of relationship alone.
5. Test notification and transparency behavior when location sharing begins, pauses, expires or is revoked.
6. Test stale sessions, cached resources and cross-tenant IDs after revocation.
7. Review the child's best interests and proportionality of each processing purpose with Kenyan counsel/privacy professional.
8. Complete a DPIA or documented DPIA determination where required.

## Decision

No child-safety certification is granted. Source safeguards are present, but authenticated browser/mobile tests, legal authority verification, DPIA review and professional approval remain outstanding.
