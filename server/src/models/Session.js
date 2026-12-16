import mongoose from 'mongoose';

// Server-side session registry: enables logout revocation and inactivity timeout.
const sessionSchema = new mongoose.Schema({
  sid: { type: String, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  ipAddress: String,
  userAgent: String,
  lastActivityAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
  revokeReason: { type: String, enum: ['logout', 'timeout', 'deactivated', 'password_change', 'admin', null], default: null },
}, { timestamps: true });

sessionSchema.index({ sid: 1 }, { unique: true });
sessionSchema.index({ user: 1, revokedAt: 1 });
// Remove session documents automatically one day after they expire.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

export default mongoose.model('Session', sessionSchema, 'sessions');
