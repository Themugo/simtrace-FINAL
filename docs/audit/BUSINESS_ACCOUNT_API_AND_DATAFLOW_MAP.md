# Business Account API and Dataflow Map

## Connected flows

### Load Business Workstation
`BusinessWorkstationPage` → `api.get('/api/institutional/dashboard')` → authenticated institutional router → visible organization membership filter → partners/agreements/requests/grants/providers → dashboard cards and status.

### Load staff
Selected organization → `GET /api/institutional/partners/:partnerId/staff` → `memberPartner` authorization → InstitutionalMember records → staff table.

### Register business
Registration form → `POST /api/institutional/partners` → Zod validation → InstitutionalPartner create + owner InstitutionalMember create → audit event + notification outbox → refresh dashboard.

### Invite staff
Staff form → `POST /api/institutional/partners/:partnerId/staff` → organization owner/admin authorization → existing SIMTRACE User lookup → invitation membership → notification outbox. Invitee must separately accept via `POST /api/institutional/staff/:memberId/accept`.

### Login and logout
Business route → shared `useAuth` session context → redirect to `/login?next=/business` when unauthenticated → login validates internal `next` destination → shared logout clears session token and redirects to login.

## Not connected
Business inspection, business verification, customer, transaction, branch, inspection report and business case dataflows are intentionally not fabricated or wired to personal-only APIs.
