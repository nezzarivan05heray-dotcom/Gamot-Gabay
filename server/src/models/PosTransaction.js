import mongoose from 'mongoose';

// Idempotency + record of stock deductions requested by POS / EHR integrations.
const posItemSchema = new mongoose.Schema({
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  medicineName: String,
  quantity: { type: Number, required: true, min: 1 },
  unit: String,
  baseQuantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, min: 0, default: 0 },
  lineTotal: { type: Number, min: 0, default: 0 },
  allocations: [{ batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch' }, lotNumber: String, quantity: Number, expirationDate: Date }],
}, { _id: false });

const posTransactionSchema = new mongoose.Schema({
  requestId: { type: String, required: true, trim: true, maxlength: 80 }, // idempotency key
  receiptNo: { type: String, required: true },
  source: { type: String, enum: ['POS-SIMULATOR', 'EXTERNAL-POS', 'EHR'], required: true },
  status: { type: String, enum: ['completed', 'failed'], default: 'completed' },
  items: [posItemSchema],
  totalAmount: { type: Number, min: 0, default: 0 },
  customerName: { type: String, trim: true, maxlength: 120, default: '' },
  prescriptionRef: { type: String, trim: true, maxlength: 80, default: '' },
  processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

posTransactionSchema.index({ requestId: 1 }, { unique: true });
posTransactionSchema.index({ receiptNo: 1 }, { unique: true });
posTransactionSchema.index({ createdAt: -1 });

export default mongoose.model('PosTransaction', posTransactionSchema, 'posTransactions');
