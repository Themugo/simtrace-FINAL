# SIMTRACE Personal Account — Implementation Report

**Foundation:** `SIMTRACE-PERSONAL-PORTAL-DASHBOARD-AUDIT-CHECKPOINT-20261129.zip`  
**Foundation SHA-256:** `e6924d8958b05d44a4dd11aa86ae70c8e31382b467a9f72ee4bc3add1aaf53a6`  
**Implementation date:** 2026-11-29  
**Scope:** seven-area personal account integration; preserve canonical Device, consent, family safeguarding, recovery evidence and institutional boundaries.

## API contract map (observed from active frontend/backend source)
| Screen | Contract | Method | Authorization / notes |
|---|---|---|---|
| Overview | `/api/devices` | GET | authenticated device list; UI consumes owner records |
| Overview | `/api/family-safety/relationships/capacity` | GET | authenticated capacity; server limits enforced |
| Overview | `/api/family-safety/invitations/pending` | GET | authenticated invitation inbox |
| Overview / Activity | `/api/alerts` | GET | authenticated alert list; pagination/filter parameters |
| Devices | `/api/devices` | GET/POST | authenticated device management; canonical Device |
| Devices | `/api/devices/transfers/pending` | GET | incoming transfer requests |
| Family | `/api/family-safety/*` | GET/POST/PATCH | relationship, consent, invitation, check-in; backend authorization |
| Safety | `/api/personal-safety/panic` | POST | authenticated self-report; idempotency key required |
| Safety | `/api/personal-safety/incidents/on-behalf` | POST | authenticated active guardian + emergency permission required |
| Safety | `/api/personal-safety/incidents` | GET | subject/reporter scoped history |
| Location | `/api/location/consents` | GET/POST | authenticated consent list/grant |
| Location | `/api/location/consents/:id/revoke` | POST | server-side revoke |
| Preferences | `/api/personal-safety/preferences` | GET/PATCH | authenticated preferences; strict schema |
| Profile | `/api/auth/update-profile` | PATCH | authenticated profile update |
| Profile | `/api/auth/change-password` | POST | current password + new password; server returns replacement token |
| Profile | `/api/auth/logout-all` | POST | tokenVersion/session revocation |
| Notifications | `/api/notification-preferences` | GET/PUT | existing preferences API |

The table records contracts found in source. It does not assert live availability or runtime behavior.
