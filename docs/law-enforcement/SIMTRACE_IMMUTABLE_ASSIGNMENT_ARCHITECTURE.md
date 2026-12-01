# Immutable Assignment Architecture

`GovernmentOfficerAssignment` stores the officer's unit/station scope, appointment reference, effective dates, lifecycle state, submitter/approver, predecessor and transfer reason digest. Approved records are not edited to represent transfers. A transfer submits a successor assignment and records its predecessor; approval supersedes the previous active assignment and activates/schedules the successor. A partial unique index permits at most one ACTIVE assignment per officer. Assignment transitions and approvals are written to the existing hash-linked governance event ledger.

**Caveat:** database administrators with unrestricted database access can still alter records. Hash-linked events provide tamper evidence, not absolute immutability. Use restricted database roles, backups and independently retained external audit anchors for stronger guarantees. Transactional transfer behavior must be verified on a MongoDB replica set before production.
