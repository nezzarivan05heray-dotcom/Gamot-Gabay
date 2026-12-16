import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema({
  supplierCode: { type: String, required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  contactPerson: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, match: [/^[0-9+()\-\s]{7,20}$/, 'Invalid phone number'] },
  email: {
    type: String, required: true, trim: true, lowercase: true,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Invalid email address'],
  },
  address: { type: String, required: true, trim: true, maxlength: 300 },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  is_archived: { type: Boolean, default: false },
  archivedAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

supplierSchema.index({ supplierCode: 1 }, { unique: true });
supplierSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
supplierSchema.index({ is_archived: 1 });

export default mongoose.model('Supplier', supplierSchema, 'suppliers');
