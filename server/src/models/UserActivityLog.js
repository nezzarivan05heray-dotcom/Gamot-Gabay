import mongoose from 'mongoose';
import { ACTIVITY_MODULES } from '../config/constants.js';
import { makeAppendOnly } from './plugins/appendOnly.js';

const userActivityLogSchema = new mongoose.Schema({
  activityCode: { type: String, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // null for unknown-user login failures
  userName: { type: String, required: true },
  userRole: { type: String, default: 'unknown' },
  action: { type: String, required: true }, // e.g. LOGIN_SUCCESS, MEDICINE_CREATED
  module: { type: String, enum: ACTIVITY_MODULES, required: true },
  description: { type: String, required: true, maxlength: 500 },
  targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
  targetModel: { type: String, default: null },
  previousValues: { type: mongoose.Schema.Types.Mixed, default: null },
  newValues: { type: mongoose.Schema.Types.Mixed, default: null },
  status: { type: String, enum: ['success', 'failure'], default: 'success' },
  ipAddress: { type: String, default: '' },
  userAgent: { type: String, default: '' },
  timestamp: { type: Date, default: Date.now },
}, { versionKey: false });

userActivityLogSchema.index({ activityCode: 1 }, { unique: true });
userActivityLogSchema.index({ timestamp: -1 });
userActivityLogSchema.index({ user: 1, timestamp: -1 });
userActivityLogSchema.index({ module: 1, action: 1, timestamp: -1 });
userActivityLogSchema.index({ userRole: 1, timestamp: -1 });

makeAppendOnly(userActivityLogSchema, 'User activity logs');

export default mongoose.model('UserActivityLog', userActivityLogSchema, 'userActivityLogs');
