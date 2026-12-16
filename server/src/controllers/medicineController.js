import mongoose from 'mongoose';
import { Medicine, Batch, StockTransaction, Supplier, nextSequence } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logActivity, diff } from '../services/activityService.js';
import { recordAudit } from '../services/auditService.js';
import { normaliseConversions, describeQuantity } from '../services/unitService.js';
import { stockLookupStages, getMedicineWithStock, recommendBatches, expiryStatus } from '../services/inventoryService.js';
import { refreshAlertsSafely } from '../services/notificationService.js';
import { getSettings } from '../services/settingsService.js';
import { escapeRegex, parsePagination } from '../utils/helpers.js';
import { CATEGORIES, DOSAGE_FORMS, PRESCRIPTION_CLASSES, UNITS } from '../config/constants.js';

const TRACKED_FIELDS = ['name', 'genericName', 'brandName', 'category', 'dosageForm', 'strength', 'manufacturer', 'barcode',
  'prescriptionClass', 'baseUnit', 'unitConversions', 'minimumStockLevel', 'unitPrice', 'description'];

const SORTABLE = {
  name: 'name', genericName: 'genericName', category: 'category', medicineCode: 'medicineCode',
  stock: 'availableQuantity', expiry: 'nearestExpiry', createdAt: 'createdAt', updatedAt: 'updatedAt',
};

// GET /api/medicines/meta - option lists for forms
export function getMeta(_req, res) {
  res.json({ success: true, data: { categories: CATEGORIES, dosageForms: DOSAGE_FORMS, prescriptionClasses: PRESCRIPTION_CLASSES, units: UNITS } });
}

// GET /api/medicines
export async function listMedicines(req, res) {
  const { search, category, stockStatus, prescriptionClass, archived } = req.query;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25 });
  const match = { is_archived: archived === 'true' ? true : archived === 'all' ? { $in: [true, false] } : false };
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    match.$or = [{ name: rx }, { genericName: rx }, { brandName: rx }, { medicineCode: rx }, { barcode: rx }, { manufacturer: rx }];
  }
  if (CATEGORIES.includes(category)) match.category = category;
  if (PRESCRIPTION_CLASSES.includes(prescriptionClass)) match.prescriptionClass = prescriptionClass;

  const sortKey = String(req.query.sort || 'name');
  const desc = sortKey.startsWith('-');
  const field = SORTABLE[desc ? sortKey.slice(1) : sortKey] || 'name';

  const pipeline = [{ $match: match }, ...stockLookupStages()];
  if (['in_stock', 'low_stock', 'out_of_stock'].includes(stockStatus)) pipeline.push({ $match: { stockStatus } });
  pipeline.push(
    { $sort: { [field]: desc ? -1 : 1, _id: 1 } },
    { $facet: { items: [{ $skip: skip }, { $limit: limit }], total: [{ $count: 'n' }] } },
  );
  const [result] = await Medicine.aggregate(pipeline);
  const total = result.total[0]?.n || 0;
  res.json({ success: true, data: result.items, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}

// GET /api/medicines/:id
export async function getMedicine(req, res) {
  const med = await getMedicineWithStock(req.params.id);
  const settings = await getSettings();
  const [batches, recentTransactions, suppliers] = await Promise.all([
    Batch.find({ medicine: med._id }).sort({ expirationDate: 1 }).populate('supplier', 'name supplierCode').lean(),
    StockTransaction.find({ medicine: med._id }).sort({ transactionDate: -1 }).limit(15)
      .populate('performedBy', 'fullName role').populate('batch', 'lotNumber batchCode').lean(),
    Supplier.find({ _id: { $in: med.suppliers || [] } }, 'name supplierCode contactPerson phone').lean(),
  ]);
  const enriched = batches.map((b) => ({ ...b, expiry: expiryStatus(b.expirationDate, settings.expiryAlertThresholds) }));
  const recommendation = await recommendBatches(med._id).catch(() => null);
  res.json({
    success: true,
    data: {
      ...med,
      quantityBreakdown: describeQuantity(med, med.availableQuantity),
      batches: enriched,
      suppliers,
      recentTransactions,
      recommendation: recommendation && {
        method: recommendation.method,
        batch: recommendation.recommended,
        expiredBatchesBlocked: recommendation.expiredBatchesBlocked,
      },
    },
  });
}

async function assertUnique(data, excludeId) {
  if (data.barcode) {
    const dupe = await Medicine.findOne({ barcode: data.barcode, ...(excludeId && { _id: { $ne: excludeId } }) }).lean();
    if (dupe) throw ApiError.conflict('Barcode already assigned to another medicine', [{ field: 'barcode', message: `Already used by ${dupe.name}` }]);
  }
  if (data.name && data.strength && data.dosageForm) {
    const dupe = await Medicine.findOne({
      name: new RegExp(`^${escapeRegex(data.name)}$`, 'i'), strength: new RegExp(`^${escapeRegex(data.strength)}$`, 'i'),
      dosageForm: data.dosageForm, ...(excludeId && { _id: { $ne: excludeId } }),
    }).lean();
    if (dupe) throw ApiError.conflict(`${data.name} ${data.strength} (${data.dosageForm}) already exists as ${dupe.medicineCode}`);
  }
}

// POST /api/medicines
export async function createMedicine(req, res) {
  const data = { ...req.body };
  if (!data.barcode) delete data.barcode;
  data.unitConversions = normaliseConversions(data.baseUnit, data.unitConversions);
  await assertUnique(data);
  const medicineCode = await nextSequence('medicine', 'MED', 4);
  const medicine = await Medicine.create({ ...data, medicineCode, createdBy: req.user._id, updatedBy: req.user._id });
  await recordAudit({ user: req.user, action: 'ADD', medicine, reason: 'Medicine record created', referenceNo: medicineCode });
  await logActivity({
    req, action: 'MEDICINE_CREATED', module: 'Medicines', description: `Created medicine ${medicine.name} ${medicine.strength} (${medicineCode})`,
    targetId: medicine._id, targetModel: 'Medicine', newValues: data,
  });
  await refreshAlertsSafely();
  res.status(201).json({ success: true, message: 'Medicine created', data: medicine });
}

// PUT /api/medicines/:id
export async function updateMedicine(req, res) {
  const medicine = await Medicine.findById(req.params.id);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  if (medicine.is_archived) throw ApiError.badRequest('Restore the medicine before editing it');
  const before = medicine.toObject();
  const data = Object.fromEntries(Object.entries(req.body).filter(([, v]) => v !== undefined));

  if (data.baseUnit || data.unitConversions) {
    const baseUnit = data.baseUnit || medicine.baseUnit;
    if (data.baseUnit && data.baseUnit !== medicine.baseUnit) {
      const hasStock = await Batch.exists({ medicine: medicine._id });
      if (hasStock) throw ApiError.badRequest('The base unit cannot be changed once batches exist (quantities are stored in base units)');
    }
    const current = data.unitConversions || medicine.unitConversions.map((c) => ({ unit: c.unit, factor: c.factor }));
    data.unitConversions = normaliseConversions(baseUnit, current);
  }
  if (data.barcode === '') {
    medicine.barcode = undefined;
    delete data.barcode;
  }
  await assertUnique({
    barcode: data.barcode, name: data.name || medicine.name, strength: data.strength || medicine.strength,
    dosageForm: data.dosageForm || medicine.dosageForm,
  }, medicine._id);

  Object.assign(medicine, data, { updatedBy: req.user._id });
  await medicine.save();
  const { previous, next, changed } = diff(before, medicine.toObject(), TRACKED_FIELDS);
  if (changed.length) {
    await recordAudit({ user: req.user, action: 'EDIT', medicine, reason: `Updated: ${changed.join(', ')}`, referenceNo: medicine.medicineCode, details: { previous, next } });
    await logActivity({
      req, action: 'MEDICINE_UPDATED', module: 'Medicines', description: `Updated ${medicine.name} ${medicine.strength}: ${changed.join(', ')}`,
      targetId: medicine._id, targetModel: 'Medicine', previousValues: previous, newValues: next,
    });
    await refreshAlertsSafely();
  }
  res.json({ success: true, message: changed.length ? 'Medicine updated' : 'No changes detected', data: medicine });
}

// PATCH /api/medicines/:id/archive  (soft delete - records are never permanently removed)
export async function archiveMedicine(req, res) {
  const medicine = await Medicine.findById(req.params.id);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  if (medicine.is_archived) throw ApiError.badRequest('Medicine is already archived');
  medicine.is_archived = true;
  medicine.archivedAt = new Date();
  medicine.archivedBy = req.user._id;
  medicine.updatedBy = req.user._id;
  await medicine.save();
  const reason = req.body?.reason || 'Archived';
  await recordAudit({ user: req.user, action: 'ARCHIVE', medicine, reason, referenceNo: medicine.medicineCode });
  await logActivity({
    req, action: 'MEDICINE_ARCHIVED', module: 'Medicines', description: `Archived ${medicine.name} ${medicine.strength}. Reason: ${reason}`,
    targetId: medicine._id, targetModel: 'Medicine', previousValues: { is_archived: false }, newValues: { is_archived: true },
  });
  await refreshAlertsSafely();
  res.json({ success: true, message: 'Medicine archived. Batch and transaction history are preserved.', data: medicine });
}

// PATCH /api/medicines/:id/restore
export async function restoreMedicine(req, res) {
  const medicine = await Medicine.findById(req.params.id);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  if (!medicine.is_archived) throw ApiError.badRequest('Medicine is not archived');
  medicine.is_archived = false;
  medicine.archivedAt = null;
  medicine.archivedBy = null;
  medicine.updatedBy = req.user._id;
  await medicine.save();
  await recordAudit({ user: req.user, action: 'RESTORE', medicine, reason: 'Restored from archive', referenceNo: medicine.medicineCode });
  await logActivity({
    req, action: 'MEDICINE_RESTORED', module: 'Medicines', description: `Restored ${medicine.name} ${medicine.strength} from archive`,
    targetId: medicine._id, targetModel: 'Medicine', previousValues: { is_archived: true }, newValues: { is_archived: false },
  });
  await refreshAlertsSafely();
  res.json({ success: true, message: 'Medicine restored', data: medicine });
}

// GET /api/medicines/:id/recommendation?method=FEFO&quantity=2&unit=box
export async function getRecommendation(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound('Medicine not found');
  const method = ['FEFO', 'FIFO'].includes(req.query.method) ? req.query.method : undefined;
  const quantity = req.query.quantity ? Number(req.query.quantity) : undefined;
  const data = await recommendBatches(req.params.id, { method, quantity, unit: req.query.unit || undefined });
  res.json({ success: true, data });
}
