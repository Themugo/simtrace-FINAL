# Production Change Control

Every production change has a unique change key and records:
- title/scope;
- risk level;
- requester and approver;
- validation plan;
- rollback plan;
- scheduled/implemented timestamps.

Emergency changes may be implemented before normal scheduling when necessary to protect availability, security or data integrity, but must be documented against the incident afterward.

Do not bundle unrelated changes into one production change record.
