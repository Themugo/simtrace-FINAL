# Station Registry Specification

A station is a `GovernanceUnit` with `unitType: STATION`; this avoids a duplicate station registry. It must be submitted under an active configured command parent and approved by a different delegated actor. Official codes are unique within authority and jurisdiction. Search is scoped by authority and jurisdiction and paginated with a maximum page size of 100.

Station records are not publicly searchable. No station CRUD HTTP endpoints are exposed in this phase. Station self-registration and station-to-station provisioning remain unavailable.
