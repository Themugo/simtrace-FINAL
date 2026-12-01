# Business Reporting and Storage Audit

The prior implementation stored report snapshots in MongoDB and used browser print. No backend PDF package or private business report object store was configured.

Added PDFKit as an isolated backend dependency and `businessReportPdf.service.ts`. It generates a SIMTRACE-branded PDF containing organization/branch context, masked IMEI, inspection reference, verification source/result/time and limitations. It excludes plaintext IMEI and personal owner/family/location information.

PDF bytes are stored in a private local directory (`BUSINESS_REPORT_STORAGE_DIR`, default `backend/private-business-reports`) with directory/file permissions, random storage key and SHA-256. Mongo `BusinessReportArtifact` stores the organization, branch, storage key, hash, size, creator and status. Download requires authentication, organization and branch-scoped report visibility; response is private/no-store and audited.

This is private local disk storage, not replicated object storage. Production deployment must mount an encrypted persistent private volume, back it up, restrict filesystem access and configure retention. Cloud object storage adapter and automatic expiry worker are not implemented.
