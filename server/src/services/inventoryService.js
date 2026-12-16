import mongoose from 'mongoose';
import {
  Batch, Medicine, Supplier, StockTransaction, InventoryAdjustment, PosTransaction, nextSequence,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { withTransaction } from '../utils/transaction.js';
import { startOfDay, DAY_MS, daysUntil } from '../utils/helpers.js';
import { supportsTransactions } from '../config/db.js';
import { recordAudit } from './auditService.js';
import { toBaseUnits } from './unitService.js';
import { getSettings } from './settingsService.js';

const { ObjectId } = mongoose.Types;

/** A batch is dispensable only if it expires on/after tomorrow (expiry day itself is not sellable). */
export const sellableCutoff = () => new Date(startOfDay().getTime() + DAY_MS);
export const isExpired = (batch) => new Date(batch.expirationDate) < sellableCutoff();

export function stockStatus(available, minimum) {
  if (available <= 0) return 'out_of_stock';
  if (available <= minimum) return 'low_stock';
  return 'in_stock';
}

export function expiryStatus(expirationDate, thresholds = [90, 60, 30]) {
  const days = daysUntil(expirationDate);
  if (days <= 0) return { status: 'expired', days, tier: null };
  const sorted = [...thresholds].sort((a, b) => a - b);
  const tier = sorted.find((t) => days <= t) ?? null;
  return { status: tier ? 'near_expiry' : 'good', days, tier };
}

/** $lookup stage that attaches live stock figures (from batches) to medicine documents. */
export function stockLookupStages() {
  const cutoff = sellableCutoff();
  return [
    {
      $lookup: {
        from: 'batches',
        let: { mid: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$medicine', '$$mid'] }, status: 'active', remainingQuantity: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              totalQuantity: { $sum: '$remainingQuantity' },
              availableQuantity: { $sum: { $cond: [{ $gte: ['$expirationDate', cutoff] }, '$remainingQuantity', 0] } },
              expiredQuantity: { $sum: { $cond: [{ $lt: ['$expirationDate', cutoff] }, '$remainingQuantity', 0] } },
              nearestExpiry: { $min: { $cond: [{ $gte: ['$expirationDate', cutoff] }, '$expirationDate', null] } },
              activeBatches: { $sum: 1 },
            },
          },
        ],
        as: 'stock',
      },
    },
    {
      $addFields: {
        totalQuantity: { $ifNull: [{ $first: '$stock.totalQuantity' }, 0] },
        availableQuantity: { $ifNull: [{ $first: '$stock.availableQuantity' }, 0] },
        expiredQuantity: { $ifNull: [{ $first: '$stock.expiredQuantity' }, 0] },
        nearestExpiry: { $ifNull: [{ $first: '$stock.nearestExpiry' }, null] },
        activeBatches: { $ifNull: [{ $first: '$stock.activeBatches' }, 0] },
      },
    },
    {
      $addFields: {
        stockStatus: {
          $switch: {
            branches: [
              { case: { $lte: ['$availableQuantity', 0] }, then: 'out_of_stock' },
              { case: { $lte: ['$availableQuantity', '$minimumStockLevel'] }, then: 'low_stock' },
            ],
            default: 'in_stock',
          },
        },
      },
    },
    { $project: { stock: 0 } },
  ];
}

export async function getMedicineWithStock(id) {
  if (!ObjectId.isValid(id)) throw ApiError.notFound('Medicine not found');
  const [doc] = await Medicine.aggregate([{ $match: { _id: new ObjectId(id) } }, ...stockLookupStages()]);
  if (!doc) throw ApiError.notFound('Medicine not found');
  return doc;
}

/** Eligible (non-expired, active, in-stock) batches ordered by the rotation method. */
export async function eligibleBatches(medicineId, method = 'FEFO', session = null) {
  const sort = method === 'FIFO'
    ? { dateReceived: 1, expirationDate: 1, _id: 1 }
    : { expirationDate: 1, dateReceived: 1, _id: 1 };
  return Batch.find({
    medicine: medicineId,
    status: 'active',
    remainingQuantity: { $gt: 0 },
    expirationDate: { $gte: sellableCutoff() },
  }).sort(sort).populate('supplier', 'name').session(session).lean();
}

/** Builds an allocation plan across batches following FEFO/FIFO. */
export function planAllocation(batches, quantity) {
  let remaining = quantity;
  const plan = [];
  for (const b of batches) {
    if (remaining <= 0) break;
    const take = Math.min(b.remainingQuantity, remaining);
    plan.push({ batch: b, quantity: take });
    remaining -= take;
  }
  return { plan, shortfall: Math.max(0, remaining) };
}

export async function recommendBatches(medicineId, { method, quantity, unit } = {}) {
  const medicine = await Medicine.findById(medicineId);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  const settings = await getSettings();
  const rotation = method || settings.defaultRotationMethod;
  const batches = await eligibleBatches(medicine._id, rotation);
  const available = batches.reduce((s, b) => s + b.remainingQuantity, 0);
  let allocation = null;
  if (quantity) {
    const { baseQuantity, factor } = toBaseUnits(medicine, quantity, unit);
    const { plan, shortfall } = planAllocation(batches, baseQuantity);
    allocation = {
      requestedBaseQuantity: baseQuantity,
      factor,
      shortfall,
      lines: plan.map((p) => ({
        batchId: p.batch._id, lotNumber: p.batch.lotNumber, batchCode: p.batch.batchCode,
        expirationDate: p.batch.expirationDate, quantity: p.quantity,
      })),
    };
  }
  const blockedExpired = await Batch.countDocuments({
    medicine: medicine._id, status: 'active', remainingQuantity: { $gt: 0 }, expirationDate: { $lt: sellableCutoff() },
  });
  return {
    medicine: { _id: medicine._id, name: medicine.name, strength: medicine.strength, baseUnit: medicine.baseUnit, unitConversions: medicine.unitConversions },
    method: rotation,
    availableQuantity: available,
    recommended: batches[0] || null,
    batches,
    allocation,
    expiredBatchesBlocked: blockedExpired,
  };
}

// ---------------------------------------------------------------------------------------------
// STOCK-IN
// ---------------------------------------------------------------------------------------------
export async function stockIn(user, data, { at } = {}) {
  // `at` is an internal option used only by the seed script to create historical sample data.
  const recordedAt = at || new Date();
  const medicine = await Medicine.findById(data.medicineId);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  if (medicine.is_archived) throw ApiError.badRequest('Cannot receive stock for an archived medicine. Restore it first.');

  let supplier = null;
  if (data.supplierId) {
    supplier = await Supplier.findById(data.supplierId);
    if (!supplier) throw ApiError.notFound('Supplier not found');
    if (supplier.is_archived) throw ApiError.badRequest('Selected supplier is archived');
  }

  const expirationDate = new Date(data.expirationDate);
  if (expirationDate < (at || sellableCutoff())) throw ApiError.badRequest('Cannot receive a batch that is already expired');
  const dateReceived = data.dateReceived ? new Date(data.dateReceived) : new Date();
  if (dateReceived.getTime() > Date.now() + 60_000) throw ApiError.badRequest('Date received cannot be in the future');

  const { baseQuantity, factor, unit, unitQuantity } = toBaseUnits(medicine, data.quantity, data.unit);
  const totalCost = Number(data.purchaseCost) || 0;
  const unitCost = baseQuantity ? +(totalCost / baseQuantity).toFixed(4) : 0;
  const lotNumber = String(data.lotNumber).trim().toUpperCase();

  return withTransaction(async (session) => {
    const referenceNo = await nextSequence('stock_in', 'SI', 6, session);
    let batch = await Batch.findOne({ medicine: medicine._id, lotNumber }).session(session);
    let previousQuantity = 0;
    let created = false;

    if (batch) {
      if (startOfDay(batch.expirationDate).getTime() !== startOfDay(expirationDate).getTime()) {
        throw ApiError.conflict(`Lot ${lotNumber} already exists with a different expiration date. Lot numbers must be unique per medicine.`);
      }
      if (batch.status === 'disposed') throw ApiError.conflict(`Lot ${lotNumber} was disposed and cannot receive new stock`);
      previousQuantity = batch.remainingQuantity;
      batch.quantityReceived += baseQuantity;
      batch.remainingQuantity += baseQuantity;
      batch.purchaseCost = +(batch.purchaseCost + totalCost).toFixed(2);
      batch.unitCost = +(batch.purchaseCost / batch.quantityReceived).toFixed(4);
      batch.status = 'active';
      batch.updatedBy = user._id;
      if (supplier && !batch.supplier) batch.supplier = supplier._id;
      await batch.save({ session });
    } else {
      created = true;
      const batchCode = await nextSequence('batch', 'BAT', 6, session);
      [batch] = await Batch.create([{
        batchCode,
        medicine: medicine._id,
        lotNumber,
        manufacturingDate: data.manufacturingDate ? new Date(data.manufacturingDate) : undefined,
        expirationDate,
        quantityReceived: baseQuantity,
        remainingQuantity: baseQuantity,
        supplier: supplier?._id,
        dateReceived,
        purchaseCost: totalCost,
        unitCost,
        receivedUnit: unit,
        receivedUnitQuantity: unitQuantity,
        notes: data.remarks || '',
        createdBy: user._id,
        updatedBy: user._id,
      }], { session });
    }

    if (supplier) {
      await Medicine.updateOne({ _id: medicine._id }, { $addToSet: { suppliers: supplier._id } }, { session });
    }

    const [txn] = await StockTransaction.create([{
      referenceNo,
      type: 'STOCK_IN',
      medicine: medicine._id,
      batch: batch._id,
      supplier: supplier?._id || null,
      quantity: baseQuantity,
      unit, unitQuantity, conversionFactor: factor,
      previousQuantity,
      newQuantity: batch.remainingQuantity,
      unitCost, totalCost,
      source: 'manual',
      remarks: data.remarks || '',
      performedBy: user._id,
      transactionDate: dateReceived,
    }], { session });

    await recordAudit({
      user, action: 'STOCK_IN', medicine, batch, quantityChanged: baseQuantity,
      previousQuantity, newQuantity: batch.remainingQuantity,
      reason: `Delivery received${supplier ? ` from ${supplier.name}` : ''}`,
      referenceNo, details: { unit, unitQuantity, factor, batchCreated: created, totalCost }, session, timestamp: recordedAt,
    });
    if (created) {
      await recordAudit({
        user, action: 'ADD', medicine, batch, quantityChanged: 0, previousQuantity: null, newQuantity: batch.remainingQuantity,
        reason: 'New batch registered via Stock-In', referenceNo, session, timestamp: recordedAt,
      });
    }

    return { transaction: txn, batch, medicine, supplier, created, baseQuantity, referenceNo };
  });
}

// ---------------------------------------------------------------------------------------------
// STOCK DEDUCTION (Stock-Out, POS, integrations)
// ---------------------------------------------------------------------------------------------

/**
 * Phase 1: reserve (atomically decrement) quantities for a set of deduction requests.
 * Every decrement is guarded so remaining quantity can never become negative and an expired
 * batch can never be touched. If any line fails, earlier decrements are compensated when
 * transactions are unavailable (standalone MongoDB).
 */
async function reserveStock(requests, session) {
  const applied = [];
  const cutoff = sellableCutoff();
  try {
    for (const r of requests) {
      for (const line of r.plan) {
        const updated = await Batch.findOneAndUpdate(
          {
            _id: line.batch._id, medicine: r.medicine._id, status: 'active',
            remainingQuantity: { $gte: line.quantity }, expirationDate: { $gte: cutoff },
          },
          { $inc: { remainingQuantity: -line.quantity } },
          { returnDocument: 'after', session },
        );
        if (!updated) {
          throw ApiError.conflict(`Batch ${line.batch.lotNumber} no longer has ${line.quantity} ${r.medicine.baseUnit}(s) available or has expired. Please refresh and try again.`);
        }
        if (updated.remainingQuantity === 0) {
          updated.status = 'depleted';
          await Batch.updateOne({ _id: updated._id }, { $set: { status: 'depleted' } }, { session });
        }
        applied.push({ request: r, line, batch: updated, previousQuantity: updated.remainingQuantity + line.quantity });
      }
    }
    return applied;
  } catch (err) {
    if (!supportsTransactions()) {
      for (const a of applied.reverse()) {
        await Batch.updateOne({ _id: a.batch._id }, { $inc: { remainingQuantity: a.line.quantity }, $set: { status: 'active' } });
      }
    }
    throw err;
  }
}

async function buildDeductionRequest(item, defaultMethod, session) {
  const medicine = await Medicine.findById(item.medicineId).session(session);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  if (medicine.is_archived) throw ApiError.badRequest(`${medicine.name} is archived and cannot be dispensed`);
  const { baseQuantity, factor, unit, unitQuantity } = toBaseUnits(medicine, item.quantity, item.unit);
  const method = item.batchId ? 'MANUAL' : (item.method || defaultMethod);

  let plan;
  if (item.batchId) {
    const batch = await Batch.findById(item.batchId).session(session).lean();
    if (!batch || String(batch.medicine) !== String(medicine._id)) throw ApiError.badRequest('Selected batch does not belong to this medicine');
    if (isExpired(batch)) throw ApiError.badRequest(`Batch ${batch.lotNumber} is expired and cannot be dispensed`);
    if (batch.status !== 'active') throw ApiError.badRequest(`Batch ${batch.lotNumber} is ${batch.status}`);
    if (batch.remainingQuantity < baseQuantity) {
      throw ApiError.badRequest(`Batch ${batch.lotNumber} only has ${batch.remainingQuantity} ${medicine.baseUnit}(s); requested ${baseQuantity}`);
    }
    plan = [{ batch, quantity: baseQuantity }];
  } else {
    const batches = await eligibleBatches(medicine._id, method, session);
    const result = planAllocation(batches, baseQuantity);
    if (result.shortfall > 0) {
      const available = baseQuantity - result.shortfall;
      throw ApiError.badRequest(`Insufficient stock for ${medicine.name} ${medicine.strength}: requested ${baseQuantity} ${medicine.baseUnit}(s), only ${available} available in non-expired batches`);
    }
    plan = result.plan;
  }
  return { medicine, baseQuantity, factor, unit, unitQuantity, method, plan, item };
}

/**
 * Deducts stock for one or more items. Returns created transactions grouped by request.
 * type: STOCK_OUT | POS_SALE
 */
export async function deductStock(user, items, { type = 'STOCK_OUT', source = 'manual', externalReference = null, recipient = '', remarks = '', referencePrefix = 'SO', at } = {}) {
  const recordedAt = at || new Date(); // `at` is used only by the seed script
  const settings = await getSettings();
  return withTransaction(async (session) => {
    const requests = [];
    // Merge-safe planning: if the same medicine appears twice, plan sequentially.
    for (const item of items) requests.push(await buildDeductionRequest(item, settings.defaultRotationMethod, session));
    const seen = new Map();
    for (const r of requests) {
      for (const line of r.plan) {
        const key = String(line.batch._id);
        const used = (seen.get(key) || 0) + line.quantity;
        if (used > line.batch.remainingQuantity) throw ApiError.badRequest(`Combined quantity for batch ${line.batch.lotNumber} exceeds what is available`);
        seen.set(key, used);
      }
    }

    const applied = await reserveStock(requests, session);
    const referenceNo = await nextSequence(referencePrefix === 'POS' ? 'pos_sale' : 'stock_out', referencePrefix, 6, session);
    const transactions = [];
    for (const a of applied) {
      const r = a.request;
      const [txn] = await StockTransaction.create([{
        referenceNo,
        type,
        medicine: r.medicine._id,
        batch: a.batch._id,
        quantity: a.line.quantity,
        unit: r.unit,
        unitQuantity: r.unitQuantity,
        conversionFactor: r.factor,
        previousQuantity: a.previousQuantity,
        newQuantity: a.batch.remainingQuantity,
        unitCost: a.batch.unitCost || 0,
        totalCost: +((a.batch.unitCost || 0) * a.line.quantity).toFixed(2),
        rotationMethod: r.method,
        source,
        externalReference,
        recipient: r.item.recipient || recipient,
        remarks: r.item.remarks || remarks,
        performedBy: user._id,
        transactionDate: recordedAt,
      }], { session });
      transactions.push(txn);
      await recordAudit({
        user, action: type === 'POS_SALE' ? 'POS_DEDUCTION' : 'STOCK_OUT', medicine: r.medicine, batch: a.batch,
        quantityChanged: -a.line.quantity, previousQuantity: a.previousQuantity, newQuantity: a.batch.remainingQuantity,
        reason: type === 'POS_SALE' ? `POS sale ${externalReference || ''}`.trim() : (r.item.remarks || remarks || 'Released / dispensed'),
        referenceNo, details: { rotationMethod: r.method, unit: r.unit, unitQuantity: r.unitQuantity }, session, timestamp: recordedAt,
      });
    }
    return { referenceNo, transactions, requests, applied };
  });
}

// ---------------------------------------------------------------------------------------------
// ADJUSTMENTS & DISPOSAL
// ---------------------------------------------------------------------------------------------
export async function createAdjustment(user, data) {
  const batch = await Batch.findById(data.batchId);
  if (!batch) throw ApiError.notFound('Batch not found');
  const medicine = await Medicine.findById(batch.medicine);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  if (batch.status === 'disposed') throw ApiError.badRequest('This batch has already been disposed');

  const { baseQuantity, unit, unitQuantity } = toBaseUnits(medicine, data.quantity, data.unit);
  const direction = data.direction;
  if (direction === 'decrease' && baseQuantity > batch.remainingQuantity) {
    throw ApiError.badRequest(`Cannot remove ${baseQuantity}; batch ${batch.lotNumber} only has ${batch.remainingQuantity} remaining`);
  }
  if (direction === 'increase') {
    if (['Damaged', 'Expired', 'Lost or Missing'].includes(data.reason)) {
      throw ApiError.badRequest(`Reason "${data.reason}" can only be used to decrease stock`);
    }
    if (batch.remainingQuantity + baseQuantity > batch.quantityReceived) {
      throw ApiError.badRequest(`Increase would exceed the ${batch.quantityReceived} originally received for this batch. Record extra stock through Stock-In.`);
    }
  }
  if (data.reason === 'Expired' && !isExpired(batch) && daysUntil(batch.expirationDate) > 0) {
    // Allow early disposal only if explained (e.g., recall); require explanation.
    if (!data.explanation?.trim()) throw ApiError.badRequest('Batch is not yet expired. Provide an explanation for early disposal.');
  }

  const isDisposal = direction === 'decrease' && ['Damaged', 'Expired'].includes(data.reason);
  const settings = await getSettings();
  const autoApprove = user.role === 'admin' && settings.adminAdjustmentsAutoApprove;

  const projectedAfter = direction === 'decrease' ? batch.remainingQuantity - baseQuantity : batch.remainingQuantity + baseQuantity;
  const adjustmentCode = await nextSequence('adjustment', 'ADJ', 6);
  const adjustment = await InventoryAdjustment.create({
    adjustmentCode,
    medicine: medicine._id,
    batch: batch._id,
    direction,
    quantity: baseQuantity,
    unit, unitQuantity,
    reason: data.reason,
    explanation: data.explanation || '',
    isDisposal,
    status: 'pending',
    quantityBefore: batch.remainingQuantity,
    quantityAfter: projectedAfter,
    requestedBy: user._id,
  });

  await recordAudit({
    user, action: 'ADJUSTMENT_REQUEST', medicine, batch,
    quantityChanged: direction === 'decrease' ? -baseQuantity : baseQuantity,
    previousQuantity: batch.remainingQuantity, newQuantity: batch.remainingQuantity,
    reason: `${data.reason}${data.explanation ? `: ${data.explanation}` : ''}`,
    referenceNo: adjustmentCode, details: { status: autoApprove ? 'auto-approved' : 'pending approval', isDisposal },
  });

  if (autoApprove) {
    return applyAdjustment(adjustment._id, user, { notes: 'Auto-approved (administrator request)', bypassSelfCheck: true });
  }
  return { adjustment, medicine, batch, applied: false };
}

export async function applyAdjustment(adjustmentId, reviewer, { notes = '', bypassSelfCheck = false } = {}) {
  return withTransaction(async (session) => {
    const adj = await InventoryAdjustment.findById(adjustmentId).session(session);
    if (!adj) throw ApiError.notFound('Adjustment not found');
    if (adj.status !== 'pending') throw ApiError.conflict(`Adjustment is already ${adj.status}`);
    if (!bypassSelfCheck && String(adj.requestedBy) === String(reviewer._id)) {
      throw ApiError.forbidden('You cannot approve an adjustment you requested (segregation of duties)');
    }
    const medicine = await Medicine.findById(adj.medicine).session(session);
    const batch = await Batch.findById(adj.batch).session(session);
    if (!batch) throw ApiError.notFound('Batch not found');

    let updated;
    if (adj.direction === 'decrease') {
      updated = await Batch.findOneAndUpdate(
        { _id: batch._id, remainingQuantity: { $gte: adj.quantity }, status: { $ne: 'disposed' } },
        { $inc: { remainingQuantity: -adj.quantity } },
        { returnDocument: 'after', session },
      );
      if (!updated) throw ApiError.conflict(`Batch ${batch.lotNumber} no longer has ${adj.quantity} units to remove`);
    } else {
      updated = await Batch.findOneAndUpdate(
        { _id: batch._id, remainingQuantity: { $lte: batch.quantityReceived - adj.quantity }, status: { $ne: 'disposed' } },
        { $inc: { remainingQuantity: adj.quantity } },
        { returnDocument: 'after', session },
      );
      if (!updated) throw ApiError.conflict('Increase would exceed the quantity originally received for this batch');
    }
    const previousQuantity = adj.direction === 'decrease' ? updated.remainingQuantity + adj.quantity : updated.remainingQuantity - adj.quantity;
    const newStatus = updated.remainingQuantity === 0 ? (adj.isDisposal ? 'disposed' : 'depleted') : 'active';
    if (newStatus !== updated.status) {
      await Batch.updateOne({ _id: updated._id }, { $set: { status: newStatus, updatedBy: reviewer._id } }, { session });
      updated.status = newStatus;
    }

    const type = adj.isDisposal ? 'DISPOSAL' : adj.direction === 'decrease' ? 'ADJUSTMENT_OUT' : 'ADJUSTMENT_IN';
    const [txn] = await StockTransaction.create([{
      referenceNo: adj.adjustmentCode,
      type,
      medicine: adj.medicine,
      batch: adj.batch,
      quantity: adj.quantity,
      unit: adj.unit,
      unitQuantity: adj.unitQuantity,
      previousQuantity,
      newQuantity: updated.remainingQuantity,
      unitCost: updated.unitCost || 0,
      totalCost: +((updated.unitCost || 0) * adj.quantity).toFixed(2),
      source: 'adjustment',
      adjustment: adj._id,
      remarks: `${adj.reason}${adj.explanation ? `: ${adj.explanation}` : ''}`,
      performedBy: adj.requestedBy,
    }], { session });

    adj.status = 'approved';
    adj.reviewedBy = reviewer._id;
    adj.reviewedAt = new Date();
    adj.reviewNotes = notes;
    adj.quantityBefore = previousQuantity;
    adj.quantityAfter = updated.remainingQuantity;
    adj.transaction = txn._id;
    await adj.save({ session });

    const signed = adj.direction === 'decrease' ? -adj.quantity : adj.quantity;
    await recordAudit({
      user: reviewer, action: 'APPROVE_ADJUSTMENT', medicine, batch: updated, quantityChanged: signed,
      previousQuantity, newQuantity: updated.remainingQuantity, reason: `${adj.reason}${adj.explanation ? `: ${adj.explanation}` : ''}`,
      referenceNo: adj.adjustmentCode, details: { notes, requestedBy: String(adj.requestedBy) }, session,
    });
    if (adj.isDisposal) {
      await recordAudit({
        user: reviewer, action: 'DISPOSE', medicine, batch: updated, quantityChanged: signed,
        previousQuantity, newQuantity: updated.remainingQuantity, reason: adj.reason, referenceNo: adj.adjustmentCode, session,
      });
    }
    return { adjustment: adj, medicine, batch: updated, transaction: txn, applied: true };
  });
}

export async function rejectAdjustment(adjustmentId, reviewer, notes) {
  const adj = await InventoryAdjustment.findById(adjustmentId);
  if (!adj) throw ApiError.notFound('Adjustment not found');
  if (adj.status !== 'pending') throw ApiError.conflict(`Adjustment is already ${adj.status}`);
  if (String(adj.requestedBy) === String(reviewer._id)) {
    throw ApiError.forbidden('You cannot review an adjustment you requested');
  }
  const medicine = await Medicine.findById(adj.medicine);
  const batch = await Batch.findById(adj.batch);
  adj.status = 'rejected';
  adj.reviewedBy = reviewer._id;
  adj.reviewedAt = new Date();
  adj.reviewNotes = notes;
  adj.quantityAfter = batch.remainingQuantity;
  await adj.save();
  await recordAudit({
    user: reviewer, action: 'REJECT_ADJUSTMENT', medicine, batch, quantityChanged: 0,
    previousQuantity: batch.remainingQuantity, newQuantity: batch.remainingQuantity,
    reason: notes, referenceNo: adj.adjustmentCode,
  });
  return { adjustment: adj, medicine, batch };
}

// ---------------------------------------------------------------------------------------------
// POS / EXTERNAL INTEGRATION (idempotent)
// ---------------------------------------------------------------------------------------------
export async function processPosDeduction(user, { requestId, items, source = 'POS-SIMULATOR', customerName = '', prescriptionRef = '' }) {
  const existing = await PosTransaction.findOne({ requestId });
  if (existing && existing.status === 'completed') return { pos: existing, duplicate: true };

  const receiptNo = existing?.receiptNo || await nextSequence('receipt', 'OR', 7);
  // Claim the request id first: the unique index stops concurrent duplicates.
  let pos = existing;
  if (!pos) {
    try {
      pos = await PosTransaction.create({ requestId, receiptNo, source, status: 'failed', items: [], processedBy: user._id, customerName, prescriptionRef });
    } catch (err) {
      if (err.code === 11000) {
        const dup = await PosTransaction.findOne({ requestId });
        if (dup?.status === 'completed') return { pos: dup, duplicate: true };
        throw ApiError.conflict('This request is already being processed');
      }
      throw err;
    }
  }

  const result = await deductStock(user, items.map((i) => ({ medicineId: i.medicineId, quantity: i.quantity, unit: i.unit })), {
    type: 'POS_SALE', source: source === 'POS-SIMULATOR' ? 'pos' : 'integration', externalReference: requestId,
    remarks: `Receipt ${receiptNo}`, referencePrefix: 'POS',
  });

  const lines = result.requests.map((r) => {
    const allocations = result.applied
      .filter((a) => a.request === r)
      .map((a) => ({ batch: a.batch._id, lotNumber: a.batch.lotNumber, quantity: a.line.quantity, expirationDate: a.batch.expirationDate }));
    const unitPrice = r.medicine.unitPrice || 0;
    return {
      medicine: r.medicine._id,
      medicineName: `${r.medicine.name} ${r.medicine.strength}`,
      quantity: r.unitQuantity,
      unit: r.unit,
      baseQuantity: r.baseQuantity,
      unitPrice,
      lineTotal: +(unitPrice * r.baseQuantity).toFixed(2),
      allocations,
    };
  });
  pos.items = lines;
  pos.totalAmount = +lines.reduce((s, l) => s + l.lineTotal, 0).toFixed(2);
  pos.status = 'completed';
  pos.customerName = customerName;
  pos.prescriptionRef = prescriptionRef;
  pos.processedBy = user._id;
  await pos.save();
  return { pos, duplicate: false, referenceNo: result.referenceNo };
}
