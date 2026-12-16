import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLE_LIST } from '../config/constants.js';

const BCRYPT_ROUNDS = 12;

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  email: {
    type: String, required: true, trim: true, lowercase: true, maxlength: 120,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Invalid email address'],
  },
  username: {
    type: String, required: true, trim: true, lowercase: true, minlength: 3, maxlength: 30,
    match: [/^[a-z0-9._-]+$/, 'Username may only contain letters, numbers, dots, underscores and dashes'],
  },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLE_LIST, required: true, default: 'viewer' },
  isActive: { type: Boolean, default: true },
  failedLoginAttempts: { type: Number, default: 0, min: 0 },
  lockUntil: { type: Date, default: null },
  lastLoginAt: { type: Date },
  passwordChangedAt: { type: Date },
  mustChangePassword: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ username: 1 }, { unique: true });
userSchema.index({ role: 1, isActive: 1 });

userSchema.virtual('isLocked').get(function isLocked() {
  return Boolean(this.lockUntil && this.lockUntil > new Date());
});

userSchema.methods.setPassword = async function setPassword(plain) {
  this.passwordHash = await bcrypt.hash(plain, BCRYPT_ROUNDS);
  this.passwordChangedAt = new Date();
};

userSchema.methods.comparePassword = function comparePassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    delete ret.__v;
    delete ret.id;
    return ret;
  },
});

export default mongoose.model('User', userSchema, 'users');
