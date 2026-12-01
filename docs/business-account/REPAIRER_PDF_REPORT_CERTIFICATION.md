# Repairer PDF report certification

**Status: SOURCE + UI INTEGRATION IMPLEMENTED; RUNTIME NOT CERTIFIED.**

The existing report artifact model and routes generate PDFs from persisted, authorized RepairJob records, store them under the configured private business report root, persist SHA-256 and size metadata, list reports by organization/branch scope, re-authorize downloads, and verify the downloaded file's SHA-256/size before sending. The repairer UI now supports report generation, report history and authenticated download using the shared SIMTRACE token key/API base configuration.

No storage integration test, filesystem permission test, runtime PDF generation test, hash-tamper test, branch/organization IDOR test or browser download test ran. Report types currently supported by source are intake, repair history, completion, handover and audit chronology; quotations/evidence index are not separately certified.
