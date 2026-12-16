import mongoose from 'mongoose';
import { ROTATION_METHODS } from '../config/constants.js';

// Singleton document (_id: 'system') holding configurable thresholds.
const settingSchema = new mongoose.Schema({
  _id: { type: String, default: 'system' },
  pharmacyName: { type: String, default: 'Gamot Gabay Pharmacy', trim: true, maxlength: 120 },
  expiryAlertThresholds: {
    type: [Number], default: [90, 60, 30],
    validate: { validator: (a) => a.length > 0 && a.every((n) => Number.isInteger(n) && n > 0 && n <= 730), message: 'Thresholds must be whole days between 1 and 730' },
  },
  defaultRotationMethod: { type: String, enum: ROTATION_METHODS, default: 'FEFO' },
  slowMovingDays: { type: Number, min: 7, max: 365, default: 60 },
  sessionTimeoutMinutes: { type: Number, min: 5, max: 60, default: 15 },
  maxFailedLogins: { type: Number, min: 3, max: 10, default: 5 },
  lockoutMinutes: { type: Number, min: 1, max: 1440, default: 15 },
  adminAdjustmentsAutoApprove: { type: Boolean, default: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, versionKey: false });

export default mongoose.model('Setting', settingSchema, 'settings');
