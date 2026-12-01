# SIMTRACE Personal Account — Implementation Report

**Foundation:** `SIMTRACE-PERSONAL-PORTAL-DASHBOARD-AUDIT-CHECKPOINT-20261129.zip`  
**Foundation SHA-256:** `e6924d8958b05d44a4dd11aa86ae70c8e31382b467a9f72ee4bc3add1aaf53a6`  
**Implementation date:** 2026-11-29  
**Scope:** seven-area personal account integration; preserve canonical Device, consent, family safeguarding, recovery evidence and institutional boundaries.

## Runtime architecture
- Frontend: Vite + React SPA, route dispatch in `src/App.tsx`.
- API client: `lib/api.ts`; bearer token from `simtrace_token`.
- Authentication state: `lib/auth.tsx`.
- Backend: modular Express API under `backend/src`; canonical router `backend/src/routes/index.ts`.
- Persistence: existing MongoDB models and PostgreSQL commercial ledger remain unchanged by this work.

## Account route map
| Area | Canonical route | Implementation page | Main API contracts observed |
|---|---|---|---|
| Overview | `/personal` | `app/personal/page.tsx` | `GET /api/devices`, family capacity, pending invitations, `GET /api/alerts` |
| My Devices | `/devices` | `app/devices/page.tsx` | `GET/POST /api/devices`, pending transfers, device detail, evidence and ownership workflows |
| Family Circle | `/guardian` | `app/guardian/page.tsx` | `/api/family-safety/families`, invitations, memberships, capacity, check-ins, consent |
| Safety Centre | `/personal/emergency` | `app/personal/emergency/page.tsx` | `/api/personal-safety/panic`, `/incidents/on-behalf`, `/incidents` |
| Location & Privacy | `/location` and `/personal/preferences` | `app/location/page.tsx`, `app/personal/preferences/page.tsx` | `/api/location/consents`, `/api/personal-safety/preferences` |
| Activity & Notifications | `/alerts` | `app/alerts/page.tsx` | `/api/alerts`, mark-read and mark-all-read |
| Account & Security | `/profile` | `app/profile/page.tsx` | `/api/auth/update-profile`, `/change-password`, `/logout-all`, notification preferences |

## Account aliases
`/personal/devices`, `/personal/family`, `/personal/safety`, `/personal/location`, `/personal/privacy`, `/personal/activity`, `/personal/security` resolve to the existing canonical page modules. They do not create duplicate account or data systems.

## Shared navigation
`components/PersonalAccountNav.tsx` supplies the seven account areas on overview, devices, family, safety, location, activity, profile and recovery. It collapses to a two-column grid on small screens.
