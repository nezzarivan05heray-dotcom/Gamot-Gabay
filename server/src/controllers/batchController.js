import { Batch, Medicine, Supplier, StockTransaction } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logActivity, diff } from '../services/activityService.js';
import { recordAudit } from '../services/auditService.js';
import { expiryStatus, sellableCutoff } from '../services/inventoryService.js';
import { refreshAlertsSafely } from '../services/notificationService.js';
import { getSettings } from '../services/settingsService.js';
import { escapeRegex, parsePagination, DAY_MS } from '../utils/helpers.js';

const SORTS = { expirationDate: 'expirationDate', dateReceived: 'dateReceived', remainingQuantity: 'remainingQuantity', lotNumber: 'lotNumber', createdAt: 'createdAt' };

// GET /api/batches
export async function listBatches(req, res) {
  const { search, medicine, supplier, status, expiry } = req.query;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25 });
  const settings = await getSettings();
  const filter = {};
  if (medicine && /^[a-f\d]{24}$/i.test(medicine)) filter.medicine = medicine;
  if (supplier && /^[a-f\d]{24}$/i.test(supplier)) filter.supplier = supplier;
  if (['active', 'depleted', 'disposed'].includes(status)) filter.status = status;
  const cutoff = sellableCutoff();
  const window = Math.max(...settings.expiryAlertThresholds);
  if (expiry === 'expired') Object.assign(filter, { expirationDate: { $lt: cutoff } });
  if (expiry === 'near_expiry') Object.assign(filter, { expirationDate: { $gte: cutoff, $lte: new Date(cutoff.getTime() + window * DAY_MS) } });
  if (expiry === 'good') Object.assign(filter, { expirationDate: { $gt: new Date(cutoff.getTime() + window * DAY_MS) } });
  if (expiry === 'expired' || expiry === 'near_expiry') {
    filter.remainingQuantity = { $gt: 0 };
    filter.status = 'active';
  }
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const meds = await Medicine.find({ $or: [{ name: rx }, { genericName: rx }, { brandName: rx }] }, '_id').lean();
    filter.$or = [{ lotNumber: rx }, { batchCode: rx }, { medicine: { $in: meds.map((m) => m._id) } }];
  }
  const sortKey = String(req.query.sort || 'expirationDate');
  const desc = sortKey.startsWith('-');
  const field = SORTS[desc ? sortKey.slice(1) : sortKey] || 'expirationDate';

  const [items, total] = await Promise.all([
    Batch.find(filter).sort({ [field]: desc ? -1 : 1, _id: 1 }).skip(skip).limit(limit)
      .populate('medicine', 'medicineCode name strength dosageForm baseUnit is_archived')
      .populate('supplier', 'name supplierCode').lean(),
    Batch.countDocuments(filter),
  ]);
  const data = items.map((b) => ({ ...b, expiry: expiryStatus(b.expirationDate, settings.expiryAlertThresholds) }));
  res.json({ success: true, data, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}

// GET /api/batches/:id
export async function getBatch(req, res) {
  const settings = await getSettings();
  const batch = await Batch.findById(req.params.id)
    .populate('medicine').populate('supplier', 'name supplierCode contactPerson phone')
    .populate('createdBy', 'fullName').populate('updatedBy', 'fullName').lean();
  if (!batch) throw ApiError.notFound('Batch not found');
  const transactions = await StockTransaction.find({ batch: batch._id }).sort({ transactionDate: -1 })
    .populate('performedBy', 'fullName role').lean();
  res.json({ success: true, data: { ...batch, expiry: expiryStatus(batch.expirationDate, settings.expiryAlertThresholds), transactions } });
}

// PUT /api/batches/:id  (admin: correct batch metadata - quantities change only through transactions)
export async function updateBatch(req, res) {
  const batch = await Batch.findById(req.params.id);
  if (!batch) throw ApiError.notFound('Batch not found');
  const medicine = await Medicine.findById(batch.medicine);
  const before = batch.toObject();
  const { lotNumber, manufacturingDate, expirationDate, supplierId, purchaseCost, notes, reason } = req.body;

  if (lotNumber && lotNumber.toUpperCase() !== batch.lotNumber) {
    const dupe = await Batch.findOne({ medicine: batch.medicine, lotNumber: lotNumber.toUpperCase(), _id: { $ne: batch._id } }).lean();
    if (dupe) throw ApiError.conflict('Another batch of this medicine already uses that lot number');
    batch.lotNumber = lotNumber;
  }
  if (manufacturingDate !== undefined) batch.manufacturingDate = manufacturingDate || undefined;
  if (expirationDate) batch.expirationDate = expirationDate;
  if (supplierId !== undefined) {
    if (supplierId) {
      const sup = await Supplier.findById(supplierId);
      if (!sup) throw ApiError.notFound('Supplier not found');
      batch.supplier = sup._id;
      await Medicine.updateOne({ _id: batch.medicine }, { $addToSet: { suppliers: sup._id } });
    } else batch.supplier = undefined;
  }
  if (purchaseCost !== undefined) {
    batch.purchaseCost = purchaseCost;
    batch.unitCost = +(purchaseCost / batch.quantityReceived).toFixed(4);
  }
  if (notes !== undefined) batch.notes = notes;
  batch.updatedBy = req.user._id;
  await batch.save();

  const fields = ['lotNumber', 'manufacturingDate', 'expirationDate', 'supplier', 'purchaseCost', 'notes'];
  const { previous, next, changed } = diff(before, batch.toObject(), fields);
  if (changed.length) {
    await recordAudit({
      user: req.user, action: 'EDIT', medicine, batch, quantityChanged: 0,
      previousQuantity: batch.remainingQuantity, newQuantity: batch.remainingQuantity,
      reason, referenceNo: batch.batchCode, details: { previous, next },
    });
    await logActivity({
      req, action: 'BATCH_UPDATED', module: 'Batches', description: `Updated batch ${batch.lotNumber} of ${medicine.name}: ${changed.join(', ')}. Reason: ${reason}`,
      targetId: batch._id, targetModel: 'Batch', previousValues: previous, newValues: next,
    });
    await refreshAlertsSafely();
  }
  res.json({ success: true, message: changed.length ? 'Batch updated' : 'No changes detected', data: batch });
}
