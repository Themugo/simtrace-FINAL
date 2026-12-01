# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Current state
The active `/repairer` page exists and connects to `/api/repairer` workflows. The Device Intelligence area is currently explanatory/informational rather than a full scanning/history workspace. Repairer dashboard, jobs, intake, device check, diagnosis, quotations, transitions, branch and staff capabilities exist in source. The experience is therefore an extension and integration, not a replacement.

## Proposed navigation
- Workspace: Overview, My Activity, Tasks & Alerts
- Device Identity: Scan/Identify, Device History, Identifier Conflicts, Previous Sightings, Verification Receipts
- Repair Operations: New Intake, Repair Jobs, Diagnosis, Quotations & Approvals, Progress, Quality Control, Collection/Handover
- Incidents & Evidence: Flagged Reviews, Submit Incident/Sighting, Evidence Vault, Escalated Cases, Purchase Evidence
- Customers & Workshop: Customers, Technicians, Assignments, Branch Operations
- Reports & Governance: Device Check Reports, Repair Performance, Staff Activity, Notifications, Audit, Subscription/Usage
- Organization: Branches, Staff/Permissions, Business Profile, Settings, Help

Do not add stock/parts inventory unless backend capability is separately implemented.

## Primary journey
Dashboard → Scan/Identify → server-side check → device profile/history projection → safe warning/acknowledgment → intake linked to Device and inspection → repair lifecycle → evidence/custody → QC → collection receipt. A failed check must preserve the draft intake and visibly show NOT_CHECKED or PROVIDER_UNAVAILABLE, never a green success.

## Desktop
Persistent/collapsible navigation, organization/branch switcher, breadcrumbs, notification access, profile/logout, search/recent devices, clear active section and visible permission scope.

## Mobile
Drawer navigation, prominent scan action, quick intake/jobs/alerts, safe scrolling, forms that remain usable with keyboard and no bottom navigation overlay. Preserve direct links and current responsive patterns.
