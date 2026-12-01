# Sentinel Vision Integration Boundary

SimTrace is being cleaned as a standalone Device/SIM/Telecom Intelligence product first. Sentinel Vision will be integrated later through stable contracts rather than shared internal database models.

## Planned boundary

`SimTrace acquisition/intelligence -> normalized intelligence event -> integration API/event contract -> Sentinel case/evidence context`

Sentinel remains the system of record for forensic cases, evidence provenance, chain of custody, review, and reporting. SimTrace remains the domain service for device, SIM, telecom, and tower intelligence.

No Sentinel-specific imports belong in the SimTrace cleanup phase.
