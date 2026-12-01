import mongoose, { Schema } from "mongoose";

const common = { timestamps: true, versionKey: false } as const;
const customerSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  branchId: { type: Schema.Types.ObjectId, ref: "InstitutionalBranch", default: null, index: true },
  customerRef: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  phone: { type: String, trim: true, maxlength: 40 },
  email: { type: String, trim: true, lowercase: true, maxlength: 254 },
  userId: { type: String, index: true },
  communicationConsent: { type: Boolean, default: false },
  createdBy: { type: String, required: true },
}, common);
customerSchema.index({ organizationId: 1, name: 1 });
customerSchema.index({ organizationId: 1, phone: 1 });

const transactionSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  branchId: { type: Schema.Types.ObjectId, ref: "InstitutionalBranch", default: null, index: true },
  transactionRef: { type: String, required: true, unique: true, index: true },
  customerId: { type: Schema.Types.ObjectId, ref: "BusinessCustomer", required: true, index: true },
  type: { type: String, enum: ["device_purchase","device_sale","trade_in","repair_service","inspection","accessory_sale","other"], required: true },
  description: { type: String, required: true, maxlength: 1000 },
  amountMinor: { type: Number, required: true, min: 0 },
  currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
  status: { type: String, enum: ["recorded","voided","refunded"], default: "recorded", index: true },
  relatedInspectionId: { type: Schema.Types.ObjectId, ref: "BusinessInspection" },
  createdBy: { type: String, required: true },
}, common);
transactionSchema.index({ organizationId: 1, createdAt: -1 });

const quotationSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  branchId: { type: Schema.Types.ObjectId, ref: "InstitutionalBranch", default: null, index: true },
  quotationRef: { type: String, required: true, unique: true, index: true },
  customerId: { type: Schema.Types.ObjectId, ref: "BusinessCustomer", required: true, index: true },
  version: { type: Number, required: true, default: 1 },
  description: { type: String, required: true, maxlength: 1500 },
  amountMinor: { type: Number, required: true, min: 0 },
  currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
  status: { type: String, enum: ["draft","sent","approved","rejected","clarification_requested","expired","superseded"], default: "draft", index: true },
  expiresAt: { type: Date, required: true },
  decisionBy: String,
  decisionAt: Date,
  decisionNote: { type: String, maxlength: 1000 },
  createdBy: { type: String, required: true },
}, common);
quotationSchema.index({ organizationId: 1, customerId: 1, createdAt: -1 });

const inventoryItemSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  branchId: { type: Schema.Types.ObjectId, ref: "InstitutionalBranch", required: true, index: true },
  itemRef: { type: String, required: true, unique: true, index: true },
  sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 80 },
  name: { type: String, required: true, trim: true, maxlength: 180 },
  category: { type: String, required: true, maxlength: 100 },
  unit: { type: String, default: "unit", maxlength: 30 },
  quantity: { type: Number, min: 0, default: 0 },
  inTransitQuantity: { type: Number, min: 0, default: 0 },
  reorderLevel: { type: Number, min: 0, default: 0 },
  active: { type: Boolean, default: true },
  createdBy: { type: String, required: true },
}, common);
inventoryItemSchema.index({ organizationId: 1, branchId: 1, sku: 1 }, { unique: true });

const stockMovementSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  branchId: { type: Schema.Types.ObjectId, ref: "InstitutionalBranch", required: true, index: true },
  itemId: { type: Schema.Types.ObjectId, ref: "BusinessInventoryItem", required: true, index: true },
  movementRef: { type: String, required: true, unique: true, index: true },
  idempotencyKey: { type: String, required: true },
  type: { type: String, enum: ["opening","received","issued","sale","repair_consumption","return","adjustment","damaged","transfer_in","transfer_out"], required: true },
  delta: { type: Number, required: true },
  balanceAfter: { type: Number, required: true, min: 0 },
  reason: { type: String, required: true, maxlength: 500 },
  relatedReference: { type: String, maxlength: 120 },
  actorId: { type: String, required: true },
}, common);
stockMovementSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true });
stockMovementSchema.index({ organizationId: 1, branchId: 1, createdAt: -1 });

export const BusinessCustomer: mongoose.Model<Record<string, any>> = mongoose.models.BusinessCustomer || mongoose.model("BusinessCustomer", customerSchema);
export const BusinessTransaction: mongoose.Model<Record<string, any>> = mongoose.models.BusinessTransaction || mongoose.model("BusinessTransaction", transactionSchema);
export const BusinessQuotation: mongoose.Model<Record<string, any>> = mongoose.models.BusinessQuotation || mongoose.model("BusinessQuotation", quotationSchema);
export const BusinessInventoryItem: mongoose.Model<Record<string, any>> = mongoose.models.BusinessInventoryItem || mongoose.model("BusinessInventoryItem", inventoryItemSchema);
export const BusinessStockMovement: mongoose.Model<Record<string, any>> = mongoose.models.BusinessStockMovement || mongoose.model("BusinessStockMovement", stockMovementSchema);
