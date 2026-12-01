import { processCommercialDocumentDeliveries } from "../src/commercial/invoiceDocuments.js";

const result = await processCommercialDocumentDeliveries(Number(process.env.COMMERCIAL_DOCUMENT_BATCH_SIZE || 10));
process.stdout.write(`${JSON.stringify(result)}\\n`);
if (result.failed) process.exitCode = 1;
