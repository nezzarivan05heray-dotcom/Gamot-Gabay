import mongoose from 'mongoose';
import { TRANSACTION_TYPES, ROTATION_METHODS } from '../config/constants.js';
import { makeAppendOnly } from './plugins/appendOnly.js';

// One document per batch movement. Several lines can share the same referenceNo.
const stockTransactionSchema = new mongoose.Schema({
  referenceNo: { type: String, required: true },
  type: { type: String, enum: TRANSACTION_TYPES, required: true },
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
  quantity: { type: Number, required: true, min: [1, 'Quantity must be at least 1'] }, // base units
  unit: { type: String },             // unit chosen by user
  unitQuantity: { type: Number },     // quantity in chosen unit
  conversionFactor: { type: Number, min: 1 },
  previousQuantity: { type: Number, required: true, min: 0 },
  newQuantity: { type: Number, required: true, min: 0 },
  unitCost: { type: Number, min: 0, default: 0 },
  totalCost: { type: Number, min: 0, default: 0 },
  rotationMethod: { type: String, enum: [...ROTATION_METHODS, 'MANUAL', null], default: null },
  source: { type: String, enum: ['manual', 'pos', 'integration', 'adjustment'], default: 'manual' },
  externalReference: { type: String, default: null },
  adjustment: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryAdjustment', default: null },
  recipient: { type: String, trim: true, maxlength: 120, default: '' },
  remarks: { type: String, trim: true, maxlength: 500, default: '' },
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  transactionDate: { type: Date, default: Date.now },
}, { timestamps: { createdAt: true, updatedAt: false } });

stockTransactionSchema.index({ referenceNo: 1 });
stockTransactionSchema.index({ type: 1, transactionDate: -1 });
stockTransactionSchema.index({ medicine: 1, transactionDate: -1 });
stockTransactionSchema.index({ batch: 1 });
stockTransactionSchema.index({ supplier: 1, transactionDate: -1 });
stockTransactionSchema.index({ performedBy: 1, transactionDate: -1 });

makeAppendOnly(stockTransactionSchema, 'Stock transactions');

export default mongoose.model('StockTransaction', stockTransactionSchema, 'stockTransactions');
