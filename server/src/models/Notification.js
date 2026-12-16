import mongoose from 'mongoose';
import { NOTIFICATION_TYPES, ROLE_LIST } from '../config/constants.js';

const notificationSchema = new mongoose.Schema({
  key: { type: String, required: true }, // de-duplication key, e.g. LOW_STOCK:<medicineId>
  type: { type: String, enum: NOTIFICATION_TYPES, required: true },
  severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'info' },
  title: { type: String, required: true, maxlength: 150 },
  message: { type: String, required: true, maxlength: 500 },
  link: { type: String, default: '' },
  audience: [{ type: String, enum: ROLE_LIST }],
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', default: null },
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null },
  readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  isResolved: { type: Boolean, default: false },
  resolvedAt: { type: Date, default: null },
}, { timestamps: true });

notificationSchema.index({ key: 1, isResolved: 1 });
notificationSchema.index({ audience: 1, isResolved: 1, createdAt: -1 });
notificationSchema.index({ type: 1 });

export default mongoose.model('Notification', notificationSchema, 'notifications');
