import mongoose from 'mongoose';
export { Device } from '../src/models/device.model.js';

// ── Theft report ──────────────────────────────────────────────────────────────
interface ITheftReport {
  imei: string;
  reportedBy: mongoose.Types.ObjectId;
  description?: string;
  policeRef?: string;
  status: 'open' | 'investigating' | 'recovered' | 'closed';
  createdAt: Date;
  resolvedAt?: Date;
}

const reportSchema = new mongoose.Schema<ITheftReport>({
  imei: { type: String, required: true, index: true },
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  description: String,
  policeRef: String,
  status: { type: String, enum: ['open', 'investigating', 'recovered', 'closed'], default: 'open' },
  createdAt: { type: Date, default: Date.now },
  resolvedAt: Date,
});
export const TheftReport = mongoose.model<ITheftReport>('TheftReport', reportSchema);

// ── Alert ─────────────────────────────────────────────────────────────────────
interface IAlert {
  imei: string;
  type: 'blacklist_ping' | 'sim_swap' | 'location_jump' | 'fraud_pattern' | 'theft_report';
  payload: any;
  narrative?: string;
  read: boolean;
  ts: Date;
}

const alertSchema = new mongoose.Schema<IAlert>({
  imei: { type: String, required: true, index: true },
  type: { type: String, enum: ['blacklist_ping', 'sim_swap', 'location_jump', 'fraud_pattern', 'theft_report'], required: true },
  payload: mongoose.Schema.Types.Mixed,
  narrative: { type: String },
  read: { type: Boolean, default: false },
  ts: { type: Date, default: Date.now },
});
alertSchema.index({ imei: 1, ts: -1 });
alertSchema.index({ read: 1, ts: -1 });
export const Alert = mongoose.model<IAlert>('Alert', alertSchema);
