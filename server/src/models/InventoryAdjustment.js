import mongoose from 'mongoose';
import { ADJUSTMENT_REASONS } from '../config/constants.js';

const inventoryAdjustmentSchema = new mongoose.Schema({
  adjustmentCode: { type: String, required: true },
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
  direction: { type: String, enum: ['increase', 'decrease'], required: true },
  quantity: { type: Number, required: true, min: [1, 'Quantity must be at least 1'] }, // base units
  unit: { type: String },
  unitQuantity: { type: Number },
  reason: { type: String, enum: ADJUSTMENT_REASONS, required: true },
  explanation: { type: String, trim: true, maxlength: 500, default: '' },
  isDisposal: { type: Boolean, default: false },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  quantityBefore: { type: Number, required: true, min: 0 }, // snapshot at request time
  quantityAfter: { type: Number, required: true, min: 0 },  // projected, then actual on approval
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  reviewNotes: { type: String, trim: true, maxlength: 500, default: '' },
  transaction: { type: mongoose.Schema.Types.ObjectId, ref: 'StockTransaction', default: null },
}, { timestamps: true });

inventoryAdjustmentSchema.index({ adjustmentCode: 1 }, { unique: true });
inventoryAdjustmentSchema.index({ status: 1, createdAt: -1 });
inventoryAdjustmentSchema.index({ medicine: 1, createdAt: -1 });
inventoryAdjustmentSchema.index({ requestedBy: 1, createdAt: -1 });

inventoryAdjustmentSchema.pre('validate', function requireExplanation() {
  if (['Other', 'Lost or Missing', 'Counting Error'].includes(this.reason) && !this.explanation?.trim()) {
    this.invalidate('explanation', `An explanation is required for reason "${this.reason}"`);
  }
});

export default mongoose.model('InventoryAdjustment', inventoryAdjustmentSchema, 'inventoryAdjustments');
