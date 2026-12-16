import mongoose from 'mongoose';
import { UNITS, CATEGORIES, DOSAGE_FORMS, PRESCRIPTION_CLASSES } from '../config/constants.js';

/**
 * Packaging conversion: how many BASE units one `unit` contains.
 * e.g. baseUnit = tablet -> [{unit:'tablet',factor:1},{unit:'strip',factor:10},{unit:'box',factor:100}]
 */
const conversionSchema = new mongoose.Schema({
  unit: { type: String, enum: UNITS, required: true },
  factor: {
    type: Number, required: true, min: [1, 'Conversion factor must be at least 1'],
    validate: { validator: Number.isInteger, message: 'Conversion factor must be a whole number' },
  },
}, { _id: false });

const medicineSchema = new mongoose.Schema({
  medicineCode: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  genericName: { type: String, required: true, trim: true, maxlength: 120 },
  brandName: { type: String, trim: true, maxlength: 120, default: '' },
  category: { type: String, enum: CATEGORIES, required: true },
  dosageForm: { type: String, enum: DOSAGE_FORMS, required: true },
  strength: { type: String, required: true, trim: true, maxlength: 40 },
  manufacturer: { type: String, trim: true, maxlength: 120, default: '' },
  barcode: { type: String, trim: true, maxlength: 64 },
  prescriptionClass: { type: String, enum: PRESCRIPTION_CLASSES, required: true, default: 'OTC' },
  baseUnit: { type: String, enum: UNITS, required: true },
  unitConversions: {
    type: [conversionSchema],
    validate: [
      {
        validator(list) {
          const units = list.map((c) => c.unit);
          return new Set(units).size === units.length;
        },
        message: 'Duplicate units in conversion table',
      },
      {
        validator(list) {
          const base = list.find((c) => c.unit === this.baseUnit);
          return Boolean(base && base.factor === 1);
        },
        message: 'The base unit must be in the conversion table with a factor of 1',
      },
    ],
  },
  minimumStockLevel: { type: Number, required: true, min: 0, default: 0 },
  unitPrice: { type: Number, min: 0, default: 0 }, // selling price per base unit (used by POS simulation)
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  suppliers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Supplier' }],
  is_archived: { type: Boolean, default: false },
  archivedAt: { type: Date, default: null },
  archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

medicineSchema.index({ medicineCode: 1 }, { unique: true });
medicineSchema.index({ barcode: 1 }, { unique: true, partialFilterExpression: { barcode: { $type: 'string', $gt: '' } } });
medicineSchema.index({ name: 1, strength: 1, dosageForm: 1 });
medicineSchema.index({ category: 1, is_archived: 1 });
medicineSchema.index({ name: 'text', genericName: 'text', brandName: 'text' });

medicineSchema.methods.factorFor = function factorFor(unit) {
  const conv = this.unitConversions.find((c) => c.unit === unit);
  return conv ? conv.factor : null;
};

export default mongoose.model('Medicine', medicineSchema, 'medicines');
