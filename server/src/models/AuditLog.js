import mongoose from 'mongoose';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { makeAppendOnly } from './plugins/appendOnly.js';

// Inventory audit trail: one immutable record per inventory-affecting operation.
const auditLogSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  userRole: { type: String, required: true },
  action: { type: String, enum: AUDIT_ACTIONS, required: true },
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', default: null },
  medicineName: { type: String, default: '' },
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null },
  lotNumber: { type: String, default: '' },
  quantityChanged: { type: Number, default: 0 }, // signed, base units
  previousQuantity: { type: Number, default: null },
  newQuantity: { type: Number, default: null },
  reason: { type: String, default: '' },
  referenceNo: { type: String, default: '' },
  details: { type: mongoose.Schema.Types.Mixed, default: null },
  timestamp: { type: Date, default: Date.now },
}, { versionKey: false });

auditLogSchema.index({ timestamp: -1 });
auditLogSchema.index({ medicine: 1, timestamp: -1 });
auditLogSchema.index({ batch: 1, timestamp: -1 });
auditLogSchema.index({ user: 1, timestamp: -1 });
auditLogSchema.index({ action: 1, timestamp: -1 });

makeAppendOnly(auditLogSchema, 'Inventory audit logs');

export default mongoose.model('AuditLog', auditLogSchema, 'auditLogs');
