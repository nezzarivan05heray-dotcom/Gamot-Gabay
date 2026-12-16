import { StockTransaction, Medicine, InventoryAdjustment } from '../models/index.js';
import { logActivity } from '../services/activityService.js';
import { stockIn, deductStock, createAdjustment, applyAdjustment, rejectAdjustment } from '../services/inventoryService.js';
import { refreshAlertsSafely } from '../services/notificationService.js';
import { describeQuantity } from '../services/unitService.js';
import { escapeRegex, parsePagination, dateRange } from '../utils/helpers.js';
import { TRANSACTION_TYPES } from '../config/constants.js';

// POST /api/stock/in
export async function postStockIn(req, res) {
  const result = await stockIn(req.user, req.body);
  const { medicine, batch, supplier, baseQuantity, referenceNo, created } = result;
  await logActivity({
    req, action: 'STOCK_IN', module: 'Stock-In',
    description: `Received ${req.body.quantity} ${req.body.unit}(s) = ${baseQuantity} ${medicine.baseUnit}(s) of ${medicine.name} ${medicine.strength}, lot ${batch.lotNumber}${supplier ? ` from ${supplier.name}` : ''} [${referenceNo}]`,
    targetId: batch._id, targetModel: 'Batch',
    newValues: { referenceNo, lotNumber: batch.lotNumber, quantity: baseQuantity, remainingQuantity: batch.remainingQuantity, batchCreated: created },
  });
  if (created) {
    await logActivity({
      req, action: 'BATCH_CREATED', module: 'Batches', description: `Created batch ${batch.batchCode} (lot ${batch.lotNumber}) for ${medicine.name}`,
      targetId: batch._id, targetModel: 'Batch',
    });
  }
  await refreshAlertsSafely();
  res.status(201).json({
    success: true,
    message: `Stock-in recorded (${referenceNo}). ${baseQuantity} ${medicine.baseUnit}(s) added to lot ${batch.lotNumber}.`,
    data: { referenceNo, transaction: result.transaction, batch, baseQuantity, breakdown: describeQuantity(medicine, baseQuantity) },
  });
}

// POST /api/stock/out
export async function postStockOut(req, res) {
  const { medicineId, quantity, unit, method, batchId, recipient, remarks } = req.body;
  const result = await deductStock(req.user, [{ medicineId, quantity, unit, method, batchId, recipient, remarks }], { recipient, remarks });
  const r = result.requests[0];
  const lines = result.applied.map((a) => ({ batchId: a.batch._id, lotNumber: a.batch.lotNumber, expirationDate: a.batch.expirationDate, quantity: a.line.quantity, remaining: a.batch.remainingQuantity }));
  await logActivity({
    req, action: 'STOCK_OUT', module: 'Stock-Out',
    description: `Released ${quantity} ${unit}(s) = ${r.baseQuantity} ${r.medicine.baseUnit}(s) of ${r.medicine.name} ${r.medicine.strength} via ${r.method} from ${lines.map((l) => `lot ${l.lotNumber} (${l.quantity})`).join(', ')} [${result.referenceNo}]`,
    targetId: r.medicine._id, targetModel: 'Medicine',
    newValues: { referenceNo: result.referenceNo, method: r.method, lines },
  });
  await refreshAlertsSafely();
  res.status(201).json({
    success: true,
    message: `Stock-out recorded (${result.referenceNo}). ${r.baseQuantity} ${r.medicine.baseUnit}(s) released using ${r.method}.`,
    data: { referenceNo: result.referenceNo, method: r.method, baseQuantity: r.baseQuantity, lines, transactions: result.transactions },
  });
}

// GET /api/stock/transactions
export async function listTransactions(req, res) {
  const { type, medicine, supplier, user, from, to, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25 });
  const filter = {};
  if (type) {
    const types = String(type).split(',').filter((t) => TRANSACTION_TYPES.includes(t));
    if (types.length) filter.type = { $in: types };
  }
  if (medicine && /^[a-f\d]{24}$/i.test(medicine)) filter.medicine = medicine;
  if (supplier && /^[a-f\d]{24}$/i.test(supplier)) filter.supplier = supplier;
  if (user && /^[a-f\d]{24}$/i.test(user)) filter.performedBy = user;
  // Staff can only see everything inventory-related; that is acceptable (read access to stock movement).
  const range = dateRange(from, to);
  if (range) filter.transactionDate = range;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const meds = await Medicine.find({ $or: [{ name: rx }, { genericName: rx }] }, '_id').lean();
    filter.$or = [{ referenceNo: rx }, { recipient: rx }, { medicine: { $in: meds.map((m) => m._id) } }];
  }
  const sort = req.query.sort === 'oldest' ? { transactionDate: 1, _id: 1 } : { transactionDate: -1, _id: -1 };
  const [items, total] = await Promise.all([
    StockTransaction.find(filter).sort(sort).skip(skip).limit(limit)
      .populate('medicine', 'medicineCode name strength baseUnit')
      .populate('batch', 'lotNumber batchCode expirationDate')
      .populate('supplier', 'name')
      .populate('performedBy', 'fullName role').lean(),
    StockTransaction.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}

// ---------------- Adjustments ----------------

// GET /api/adjustments
export async function listAdjustments(req, res) {
  const { status, reason, medicine, from, to } = req.query;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25 });
  const filter = {};
  if (['pending', 'approved', 'rejected'].includes(status)) filter.status = status;
  if (reason) filter.reason = String(reason);
  if (medicine && /^[a-f\d]{24}$/i.test(medicine)) filter.medicine = medicine;
  const range = dateRange(from, to);
  if (range) filter.createdAt = range;
  const [items, total, pendingCount] = await Promise.all([
    InventoryAdjustment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate('medicine', 'medicineCode name strength baseUnit')
      .populate('batch', 'lotNumber batchCode expirationDate remainingQuantity')
      .populate('requestedBy', 'fullName role')
      .populate('reviewedBy', 'fullName role').lean(),
    InventoryAdjustment.countDocuments(filter),
    InventoryAdjustment.countDocuments({ status: 'pending' }),
  ]);
  res.json({ success: true, data: items, meta: { page, limit, total, pages: Math.ceil(total / limit), pendingCount } });
}

// POST /api/adjustments
export async function postAdjustment(req, res) {
  const result = await createAdjustment(req.user, req.body);
  const { adjustment, medicine, batch, applied } = result;
  const verb = adjustment.isDisposal ? 'Disposal' : 'Adjustment';
  await logActivity({
    req, action: adjustment.isDisposal ? 'DISPOSAL_REQUESTED' : 'ADJUSTMENT_REQUESTED', module: 'Adjustments',
    description: `${verb} ${adjustment.adjustmentCode}: ${adjustment.direction} ${medicine.name} lot ${batch.lotNumber} by ${adjustment.quantity} (${adjustment.reason})${applied ? ' - auto-approved' : ' - pending approval'}`,
    targetId: adjustment._id, targetModel: 'InventoryAdjustment',
    previousValues: { remainingQuantity: adjustment.quantityBefore }, newValues: { remainingQuantity: adjustment.quantityAfter, status: adjustment.status },
  });
  if (applied) {
    await logActivity({
      req, action: adjustment.isDisposal ? 'MEDICINE_DISPOSED' : 'ADJUSTMENT_APPROVED', module: 'Adjustments',
      description: `${verb} ${adjustment.adjustmentCode} applied: lot ${batch.lotNumber} ${adjustment.quantityBefore} → ${adjustment.quantityAfter}`,
      targetId: adjustment._id, targetModel: 'InventoryAdjustment',
    });
  }
  await refreshAlertsSafely();
  res.status(201).json({
    success: true,
    message: applied ? `${verb} ${adjustment.adjustmentCode} applied.` : `${verb} ${adjustment.adjustmentCode} submitted for administrator approval.`,
    data: adjustment,
  });
}

// PATCH /api/adjustments/:id/approve
export async function approveAdjustment(req, res) {
  const { adjustment, batch } = await applyAdjustment(req.params.id, req.user, { notes: req.body?.notes || '' });
  await logActivity({
    req, action: adjustment.isDisposal ? 'MEDICINE_DISPOSED' : 'ADJUSTMENT_APPROVED', module: 'Adjustments',
    description: `Approved ${adjustment.adjustmentCode}: lot ${batch.lotNumber} ${adjustment.quantityBefore} → ${adjustment.quantityAfter} (${adjustment.reason})`,
    targetId: adjustment._id, targetModel: 'InventoryAdjustment',
    previousValues: { status: 'pending', remainingQuantity: adjustment.quantityBefore }, newValues: { status: 'approved', remainingQuantity: adjustment.quantityAfter },
  });
  await refreshAlertsSafely();
  res.json({ success: true, message: `Adjustment ${adjustment.adjustmentCode} approved and applied`, data: adjustment });
}

// PATCH /api/adjustments/:id/reject
export async function rejectAdjustmentCtrl(req, res) {
  const { adjustment } = await rejectAdjustment(req.params.id, req.user, req.body.notes);
  await logActivity({
    req, action: 'ADJUSTMENT_REJECTED', module: 'Adjustments',
    description: `Rejected ${adjustment.adjustmentCode}. Reason: ${req.body.notes}`,
    targetId: adjustment._id, targetModel: 'InventoryAdjustment', previousValues: { status: 'pending' }, newValues: { status: 'rejected' },
  });
  await refreshAlertsSafely();
  res.json({ success: true, message: `Adjustment ${adjustment.adjustmentCode} rejected`, data: adjustment });
}

