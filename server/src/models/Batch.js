import mongoose from 'mongoose';

const batchSchema = new mongoose.Schema({
  batchCode: { type: String, required: true },
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  lotNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
  manufacturingDate: { type: Date },
  expirationDate: { type: Date, required: true },
  quantityReceived: { type: Number, required: true, min: [1, 'Quantity received must be at least 1'] },
  remainingQuantity: { type: Number, required: true, min: [0, 'Remaining quantity cannot be negative'] },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier' },
  dateReceived: { type: Date, required: true, default: Date.now },
  purchaseCost: { type: Number, min: 0, default: 0 }, // total cost of the delivery for this batch
  unitCost: { type: Number, min: 0, default: 0 },     // cost per base unit
  receivedUnit: { type: String },
  receivedUnitQuantity: { type: Number, min: 0 },
  status: { type: String, enum: ['active', 'depleted', 'disposed'], default: 'active' },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

batchSchema.index({ batchCode: 1 }, { unique: true });
batchSchema.index({ medicine: 1, lotNumber: 1 }, { unique: true });
batchSchema.index({ medicine: 1, status: 1, expirationDate: 1 }); // FEFO lookups
batchSchema.index({ medicine: 1, status: 1, dateReceived: 1 });   // FIFO lookups
batchSchema.index({ expirationDate: 1 });
batchSchema.index({ supplier: 1 });

batchSchema.pre('validate', function validateDates() {
  if (this.manufacturingDate && this.expirationDate && this.manufacturingDate >= this.expirationDate) {
    this.invalidate('expirationDate', 'Expiration date must be after the manufacturing date');
  }
  if (this.manufacturingDate && this.dateReceived && this.manufacturingDate > this.dateReceived) {
    this.invalidate('manufacturingDate', 'Manufacturing date cannot be after the date received');
  }
  if (this.remainingQuantity > this.quantityReceived) {
    this.invalidate('remainingQuantity', 'Remaining quantity cannot exceed quantity received');
  }
});

export default mongoose.model('Batch', batchSchema, 'batches');
