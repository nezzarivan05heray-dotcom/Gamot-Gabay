import { z } from 'zod';
import {
  ROLE_LIST, UNITS, CATEGORIES, DOSAGE_FORMS, PRESCRIPTION_CLASSES, ADJUSTMENT_REASONS, ROTATION_METHODS,
} from '../config/constants.js';

const objectId = (label = 'ID') => z.string({ error: `${label} is required` }).regex(/^[a-f\d]{24}$/i, `Invalid ${label}`);
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const email = z.string({ error: 'Email is required' }).trim().toLowerCase().max(120).regex(emailRe, 'Enter a valid email address');
const optionalText = (max) => z.string().trim().max(max).optional().default('');
const text = (max) => z.string().trim().max(max);

/** Partial version of a field map for PATCH-style updates: no defaults are applied. */
const partialOf = (fields, overrides = {}) => z.object(
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, (overrides[k] || v).optional()])),
);
const date = (label) => z.coerce.date({ error: `${label} must be a valid date` })
  .refine((d) => !Number.isNaN(d.getTime()), `${label} must be a valid date`)
  .refine((d) => d.getFullYear() > 1990 && d.getFullYear() < 2100, `${label} is out of range`);
const positiveInt = (label) => z.coerce.number({ error: `${label} must be a number` })
  .int(`${label} must be a whole number`).positive(`${label} must be greater than zero`).max(10_000_000, `${label} is too large`);

export const strongPassword = z.string({ error: 'Password is required' })
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password is too long')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[0-9]/, 'Password must contain a number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain a symbol');

const username = z.string({ error: 'Username is required' }).trim().toLowerCase()
  .min(3, 'Username must be at least 3 characters').max(30)
  .regex(/^[a-z0-9._-]+$/, 'Username may only contain letters, numbers, dots, underscores and dashes');

// ---------------- Auth ----------------
export const loginSchema = z.object({
  identifier: z.string({ error: 'Email or username is required' }).trim().min(1, 'Email or username is required').max(120),
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: strongPassword,
  confirmPassword: z.string(),
}).refine((d) => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] })
  .refine((d) => d.newPassword !== d.currentPassword, { message: 'New password must differ from the current one', path: ['newPassword'] });

// ---------------- Users ----------------
export const createUserSchema = z.object({
  fullName: z.string({ error: 'Full name is required' }).trim().min(2, 'Full name is required').max(100),
  email,
  username,
  password: strongPassword,
  confirmPassword: z.string({ error: 'Please confirm the password' }),
  role: z.enum(ROLE_LIST, { error: 'Select a valid role' }),
}).refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  email: email.optional(),
  username: username.optional(),
  role: z.enum(ROLE_LIST).optional(),
}).refine((d) => Object.keys(d).length > 0, 'Nothing to update');

export const setStatusSchema = z.object({ isActive: z.boolean({ error: 'isActive must be true or false' }) });

export const resetPasswordSchema = z.object({
  newPassword: strongPassword,
  confirmPassword: z.string(),
}).refine((d) => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
});

// ---------------- Medicines ----------------
const conversion = z.object({ unit: z.enum(UNITS, { error: 'Invalid unit' }), factor: positiveInt('Conversion factor') });

const medicineBase = {
  name: z.string({ error: 'Medicine name is required' }).trim().min(2, 'Medicine name is required').max(120),
  genericName: z.string({ error: 'Generic name is required' }).trim().min(2, 'Generic name is required').max(120),
  brandName: optionalText(120),
  category: z.enum(CATEGORIES, { error: 'Select a valid category' }),
  dosageForm: z.enum(DOSAGE_FORMS, { error: 'Select a valid dosage form' }),
  strength: z.string({ error: 'Strength is required' }).trim().min(1, 'Strength is required').max(40),
  manufacturer: optionalText(120),
  barcode: z.string().trim().max(64).regex(/^[A-Za-z0-9-]*$/, 'Barcode may only contain letters, digits and dashes').optional(),
  prescriptionClass: z.enum(PRESCRIPTION_CLASSES, { error: 'Select a prescription classification' }),
  baseUnit: z.enum(UNITS, { error: 'Select a valid base unit' }),
  unitConversions: z.array(conversion).max(8).optional().default([]),
  minimumStockLevel: z.coerce.number().int('Minimum stock must be a whole number').min(0, 'Minimum stock cannot be negative').max(1_000_000),
  unitPrice: z.coerce.number().min(0, 'Price cannot be negative').max(1_000_000).optional().default(0),
  description: optionalText(1000),
};

export const createMedicineSchema = z.object(medicineBase);
export const updateMedicineSchema = partialOf(medicineBase, {
  brandName: text(120), manufacturer: text(120), description: text(1000),
  unitConversions: z.array(conversion).max(8),
  unitPrice: z.coerce.number().min(0, 'Price cannot be negative').max(1_000_000),
}).refine((d) => Object.values(d).some((v) => v !== undefined), 'Nothing to update');

// ---------------- Suppliers ----------------
const supplierBase = {
  name: z.string({ error: 'Supplier name is required' }).trim().min(2, 'Supplier name is required').max(120),
  contactPerson: z.string({ error: 'Contact person is required' }).trim().min(2, 'Contact person is required').max(100),
  phone: z.string({ error: 'Phone is required' }).trim().regex(/^[0-9+()\-\s]{7,20}$/, 'Enter a valid phone number'),
  email,
  address: z.string({ error: 'Address is required' }).trim().min(5, 'Address is required').max(300),
  notes: optionalText(500),
};
export const createSupplierSchema = z.object(supplierBase);
export const updateSupplierSchema = partialOf(supplierBase, { notes: text(500) })
  .refine((d) => Object.values(d).some((v) => v !== undefined), 'Nothing to update');

// ---------------- Batches ----------------
export const updateBatchSchema = z.object({
  lotNumber: z.string().trim().min(1).max(40).optional(),
  manufacturingDate: date('Manufacturing date').optional().nullable(),
  expirationDate: date('Expiration date').optional(),
  supplierId: objectId('supplier').optional().nullable(),
  purchaseCost: z.coerce.number().min(0, 'Purchase cost cannot be negative').optional(),
  notes: text(500).optional(),
  reason: z.string({ error: 'A reason for the change is required' }).trim().min(3, 'A reason for the change is required').max(300),
});

// ---------------- Stock ----------------
export const stockInSchema = z.object({
  medicineId: objectId('medicine'),
  supplierId: objectId('supplier'),
  lotNumber: z.string({ error: 'Lot number is required' }).trim().min(1, 'Lot number is required').max(40)
    .regex(/^[A-Za-z0-9\-/]+$/, 'Lot number may only contain letters, digits, dashes and slashes'),
  manufacturingDate: date('Manufacturing date').optional(),
  expirationDate: date('Expiration date'),
  dateReceived: date('Date received').optional(),
  quantity: positiveInt('Quantity'),
  unit: z.enum(UNITS, { error: 'Select a valid unit' }),
  purchaseCost: z.coerce.number().min(0, 'Purchase cost cannot be negative').max(100_000_000).optional().default(0),
  remarks: optionalText(500),
}).refine((d) => !d.manufacturingDate || d.manufacturingDate < d.expirationDate, {
  message: 'Expiration date must be after the manufacturing date', path: ['expirationDate'],
});

export const stockOutSchema = z.object({
  medicineId: objectId('medicine'),
  quantity: positiveInt('Quantity'),
  unit: z.enum(UNITS, { error: 'Select a valid unit' }),
  method: z.enum(ROTATION_METHODS).optional(),
  batchId: objectId('batch').optional(),
  recipient: optionalText(120),
  remarks: optionalText(500),
});

export const adjustmentSchema = z.object({
  batchId: objectId('batch'),
  direction: z.enum(['increase', 'decrease'], { error: 'Choose increase or decrease' }),
  quantity: positiveInt('Quantity'),
  unit: z.enum(UNITS).optional(),
  reason: z.enum(ADJUSTMENT_REASONS, { error: 'Select a reason for the adjustment' }),
  explanation: optionalText(500),
}).refine((d) => !['Other', 'Lost or Missing', 'Counting Error'].includes(d.reason) || d.explanation.length >= 5, {
  message: 'Please explain this adjustment (at least 5 characters)', path: ['explanation'],
});

export const reviewSchema = z.object({ notes: optionalText(500) });
export const rejectSchema = z.object({ notes: z.string({ error: 'A reason for rejection is required' }).trim().min(3, 'A reason for rejection is required').max(500) });

// ---------------- POS / Integration ----------------
export const posSchema = z.object({
  requestId: z.string({ error: 'requestId is required' }).trim().min(6).max(80).regex(/^[A-Za-z0-9_-]+$/, 'requestId may only contain letters, digits, _ and -'),
  customerName: optionalText(120),
  prescriptionRef: optionalText(80),
  items: z.array(z.object({
    medicineId: objectId('medicine'),
    quantity: positiveInt('Quantity'),
    unit: z.enum(UNITS).optional(),
  })).min(1, 'At least one item is required').max(50),
});

// ---------------- Settings ----------------
export const settingsSchema = z.object({
  pharmacyName: z.string().trim().min(2).max(120).optional(),
  expiryAlertThresholds: z.array(z.coerce.number().int().min(1).max(730)).min(1).max(6).optional(),
  defaultRotationMethod: z.enum(ROTATION_METHODS).optional(),
  slowMovingDays: z.coerce.number().int().min(7).max(365).optional(),
  sessionTimeoutMinutes: z.coerce.number().int().min(5).max(60).optional(),
  maxFailedLogins: z.coerce.number().int().min(3).max(10).optional(),
  lockoutMinutes: z.coerce.number().int().min(1).max(1440).optional(),
  adminAdjustmentsAutoApprove: z.boolean().optional(),
});
