# National Hierarchy Data Model

`GovernanceUnit` represents national authority, ministry, national command, regional command, county command, subcounty command, station and subordinate operational unit. It stores a stable unit ID, official code/name, authority and jurisdiction references, parent ID, lifecycle status, effective/closure dates, creator/approver and version.

Indexes support authority/jurisdiction/code uniqueness, parent/type/status traversal and text search. The service enforces parent type, active parent, same authority and jurisdiction, actor delegation to the parent, no root creation through ordinary hierarchy administration, submitter/approver separation, approval evidence digest and version increments.

The parent matrix is a conservative initial configurable contract, not a statement of official police organization. Government-confirmed jurisdiction configuration must precede real institutional data import.
