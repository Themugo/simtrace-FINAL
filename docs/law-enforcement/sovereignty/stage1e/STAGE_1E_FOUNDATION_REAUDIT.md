# Stage 1E Foundation Re-audit

**Foundation:** `SIMTRACE-STAGE1D-AUTHORITY-SOVEREIGNTY-PARTIAL-CHECKPOINT-20261129.zip`  
**Expected SHA-256:** `a0d40ac1e7ce63277fcddecf3714a67cefa041d1176768f0f6b1330344c3309b`  
**Result:** checksum matched; ZIP integrity passed; no Git metadata was present in the archive extraction, so repository history could not be inspected.

The source contains a dedicated authority connection factory, separate provider and authority Express composition roots, a disabled authority startup gate, and Stage 1D canonical-reference utilities. Before this phase, governance, officer and investigation model modules registered globally. Their services imported those model exports directly and created transactions through `mongoose.startSession()`.

Stage 1E extracted three pure schema modules and introduced an explicit authority model factory, connection-bound repository adapters and a persistence composition helper. This is a partial architecture cutover, not a completed service migration.

Known baseline issues retained: cross-database `ObjectId` references remain in the investigation schema; shared institutional/business models, evidence metadata/custody and notifications/outbox are not authority-bound; existing law-enforcement service modules still contain legacy model imports and default-connection session creation; no actual authority MongoDB was provisioned.

