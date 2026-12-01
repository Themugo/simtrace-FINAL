# Operator Quick Start

### Release
1. Review `RELEASE-CHECKLIST.md`.
2. Run `npm run ops:validate` from `backend`.
3. Run the existing INFRA-09 security regression gate.
4. Complete staging certification before production.
5. Deploy the immutable artifact and verify `/api/health` + `/api/ready`.

### Migration
From `backend`: `npm run db:migrate` with `POSTGRES_URL` or `DATABASE_URL` set.

### Rollback
Use `ROLLBACK.md`; never improvise destructive database rollback SQL during an incident.

### Incident
Use `INCIDENT-RESPONSE.md`; preserve audit/evidence integrity and record request IDs/timestamps.

### Recovery
Use the INFRA-08 backup/restore and DR scripts, governed by `BACKUP-RETENTION.md`.
