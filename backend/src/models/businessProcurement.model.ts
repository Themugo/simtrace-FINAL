import mongoose, { Schema } from "mongoose";
const timestamps = { timestamps: true, versionKey: false } as const;
const supplierSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  supplierRef: { type: String, required: true, unique: true },
  name: { type: String, required: true, trim: true, maxlength: 180 },
  email: { type: String, lowercase: true, trim: true, maxlength: 254 },
  phone: { type: String, trim: true, maxlength: 40 },
  address: { type: String, trim: true, maxlength: 500 },
  categories: [{ type: String, maxlength: 100 }],
  status: { type: String, enum: ["active","suspended","closed"], default: "active", index: true },
  createdBy: { type: String, required: true }
}, timestamps);
supplierSchema.index({ organizationId: 1, name: 1 });
const purchaseOrderSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  branchId: { type: Schema.Types.ObjectId, ref: "InstitutionalBranch", required: true, index: true },
  supplierId: { type: Schema.Types.ObjectId, ref: "BusinessSupplier", required: true, index: true },
  orderRef: { type: String, required: true, unique: true },
  lines: [{ itemId: { type: Schema.Types.ObjectId, ref: "BusinessInventoryItem", required: true }, sku: String, name: String, quantity: { type: Number, min: 1, required: true }, receivedQuantity: { type: Number, min: 0, default: 0 }, unitCostMinor: { type: Number, min: 0, required: true } }],
  currency: { type: String, required: true, match: /^[A-Z]{3}$/ },
  totalMinor: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["draft","submitted","approved","sent","partially_received","received","cancelled","closed"], default: "draft", index: true },
  expectedAt: Date, createdBy: { type: String, required: true }, approvedBy: String, approvedAt: Date, sentAt: Date, cancelledAt: Date,
  receipts: [{ receiptRef: String, idempotencyKey: String, requestHash: { type: String, match: /^[a-f0-9]{64}$/ }, lines: [{ itemId: Schema.Types.ObjectId, quantity: Number, rejectedQuantity: Number, note: String }], receivedBy: String, receivedAt: Date }]
}, timestamps);
purchaseOrderSchema.index({ organizationId: 1, branchId: 1, status: 1, createdAt: -1 });
purchaseOrderSchema.index({ organizationId: 1, "receipts.idempotencyKey": 1 }, { unique: true, sparse: true });
const transferSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  transferRef: { type: String, required: true, unique: true },
  sourceBranchId: { type: Schema.Types.ObjectId, ref: "InstitutionalBranch", required: true },
  destinationBranchId: { type: Schema.Types.ObjectId, ref: "InstitutionalBranch", required: true },
  lines: [{ sourceItemId: { type: Schema.Types.ObjectId, ref: "BusinessInventoryItem", required: true }, destinationItemId: { type: Schema.Types.ObjectId, ref: "BusinessInventoryItem" }, sku: String, name: String, quantity: { type: Number, min: 1, required: true }, receivedQuantity: { type: Number, min: 0, default: 0 } }],
  status: { type: String, enum: ["draft","submitted","approved","dispatched","in_transit","partially_received","received","rejected","cancelled"], default: "draft", index: true },
  createdBy: { type: String, required: true }, approvedBy: String, dispatchedBy: String, dispatchedAt: Date, receivedBy: String, receivedAt: Date, idempotencyKey: { type: String, required: true }, requestHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  receiptRequests: [{ idempotencyKey: { type: String, required: true }, requestHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ }, receivedBy: String, receivedAt: Date }]
}, timestamps);
transferSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true });
transferSchema.index({ organizationId: 1, sourceBranchId: 1, status: 1 });
export const BusinessSupplier: mongoose.Model<Record<string, any>> = mongoose.models.BusinessSupplier || mongoose.model("BusinessSupplier", supplierSchema);
export const BusinessPurchaseOrder: mongoose.Model<Record<string, any>> = mongoose.models.BusinessPurchaseOrder || mongoose.model("BusinessPurchaseOrder", purchaseOrderSchema);
export const BusinessStockTransfer: mongoose.Model<Record<string, any>> = mongoose.models.BusinessStockTransfer || mongoose.model("BusinessStockTransfer", transferSchema);
