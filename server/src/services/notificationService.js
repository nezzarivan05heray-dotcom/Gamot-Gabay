import { Medicine, Batch, Notification, InventoryAdjustment, StockTransaction } from '../models/index.js';
import { getSettings } from './settingsService.js';
import { stockLookupStages, expiryStatus, sellableCutoff } from './inventoryService.js';
import { DAY_MS } from '../utils/helpers.js';

const ALL_ROLES = ['admin', 'staff', 'viewer'];
const MANAGED_TYPES = ['LOW_STOCK', 'OUT_OF_STOCK', 'NEAR_EXPIRY', 'EXPIRED', 'SLOW_MOVING', 'PENDING_ADJUSTMENT'];

let running = null;

/**
 * Re-evaluates every inventory alert from live database state.
 * Creates notifications for newly detected conditions and resolves those no longer true.
 */
export function refreshInventoryAlerts() {
  // Collapse concurrent refreshes into one run.
  if (!running) {
    running = doRefresh().finally(() => { running = null; });
  }
  return running;
}

async function doRefresh() {
  const settings = await getSettings();
  const desired = new Map();

  // 1. Stock level alerts
  const meds = await Medicine.aggregate([{ $match: { is_archived: false } }, ...stockLookupStages()]);
  for (const m of meds) {
    const label = `${m.name} ${m.strength}`;
    if (m.stockStatus === 'out_of_stock') {
      desired.set(`OUT_OF_STOCK:${m._id}`, {
        type: 'OUT_OF_STOCK', severity: 'critical', title: 'Out of stock',
        message: `${label} has no sellable stock left.`, link: `/medicines/${m._id}`, medicine: m._id, audience: ALL_ROLES,
      });
    } else if (m.stockStatus === 'low_stock') {
      desired.set(`LOW_STOCK:${m._id}`, {
        type: 'LOW_STOCK', severity: 'warning', title: 'Low stock',
        message: `${label} is at ${m.availableQuantity} ${m.baseUnit}(s), at or below the minimum of ${m.minimumStockLevel}.`,
        link: `/medicines/${m._id}`, medicine: m._id, audience: ALL_ROLES,
      });
    }
  }

  // 2. Expiry alerts (per batch, escalating per threshold tier)
  const maxWindow = Math.max(...settings.expiryAlertThresholds);
  const horizon = new Date(Date.now() + maxWindow * DAY_MS);
  const batches = await Batch.find({ status: 'active', remainingQuantity: { $gt: 0 }, expirationDate: { $lte: horizon } })
    .populate('medicine', 'name strength baseUnit is_archived').lean();
  for (const b of batches) {
    if (!b.medicine || b.medicine.is_archived) continue;
    const label = `${b.medicine.name} ${b.medicine.strength} (Lot ${b.lotNumber})`;
    const ex = expiryStatus(b.expirationDate, settings.expiryAlertThresholds);
    if (ex.status === 'expired') {
      desired.set(`EXPIRED:${b._id}`, {
        type: 'EXPIRED', severity: 'critical', title: 'Expired batch in stock',
        message: `${label} expired and still has ${b.remainingQuantity} ${b.medicine.baseUnit}(s). It is blocked from dispensing; record a disposal.`,
        link: '/expiry', medicine: b.medicine._id, batch: b._id, audience: ALL_ROLES,
      });
    } else if (ex.status === 'near_expiry') {
      desired.set(`NEAR_EXPIRY:${b._id}:${ex.tier}`, {
        type: 'NEAR_EXPIRY', severity: ex.tier <= 30 ? 'critical' : 'warning', title: `Expiring within ${ex.tier} days`,
        message: `${label} expires in ${ex.days} day(s) with ${b.remainingQuantity} ${b.medicine.baseUnit}(s) remaining.`,
        link: '/expiry', medicine: b.medicine._id, batch: b._id, audience: ALL_ROLES,
      });
    }
  }

  // 3. Slow-moving inventory: stock on hand for longer than N days without any outgoing movement.
  const since = new Date(Date.now() - settings.slowMovingDays * DAY_MS);
  const moved = await StockTransaction.distinct('medicine', { type: { $in: ['STOCK_OUT', 'POS_SALE'] }, transactionDate: { $gte: since } });
  const movedSet = new Set(moved.map(String));
  const oldStock = await Batch.aggregate([
    { $match: { status: 'active', remainingQuantity: { $gt: 0 }, dateReceived: { $lte: since }, expirationDate: { $gte: sellableCutoff() } } },
    { $group: { _id: '$medicine', qty: { $sum: '$remainingQuantity' } } },
  ]);
  const medMap = new Map(meds.map((m) => [String(m._id), m]));
  for (const s of oldStock) {
    const m = medMap.get(String(s._id));
    if (!m || movedSet.has(String(s._id))) continue;
    desired.set(`SLOW_MOVING:${m._id}`, {
      type: 'SLOW_MOVING', severity: 'info', title: 'Slow-moving inventory',
      message: `${m.name} ${m.strength} has had no stock released in ${settings.slowMovingDays} days (${s.qty} ${m.baseUnit}(s) on hand).`,
      link: `/medicines/${m._id}`, medicine: m._id, audience: ['admin', 'viewer', 'staff'],
    });
  }

  // 4. Pending adjustment approvals (admins only)
  const pending = await InventoryAdjustment.find({ status: 'pending' }).populate('medicine', 'name strength').populate('requestedBy', 'fullName').lean();
  for (const a of pending) {
    desired.set(`PENDING_ADJUSTMENT:${a._id}`, {
      type: 'PENDING_ADJUSTMENT', severity: 'warning', title: 'Adjustment awaiting approval',
      message: `${a.requestedBy?.fullName || 'A user'} requested to ${a.direction} ${a.medicine?.name || ''} ${a.medicine?.strength || ''} by ${a.quantity} (${a.reason}). Ref ${a.adjustmentCode}.`,
      link: '/adjustments', medicine: a.medicine?._id, audience: ['admin'],
    });
  }

  // Reconcile with existing unresolved notifications
  const open = await Notification.find({ isResolved: false, type: { $in: MANAGED_TYPES } }).lean();
  const openKeys = new Set(open.map((n) => n.key));
  const toCreate = [...desired.entries()].filter(([key]) => !openKeys.has(key)).map(([key, n]) => ({ key, ...n }));
  const toResolve = open.filter((n) => !desired.has(n.key)).map((n) => n._id);

  if (toCreate.length) await Notification.insertMany(toCreate);
  if (toResolve.length) await Notification.updateMany({ _id: { $in: toResolve } }, { $set: { isResolved: true, resolvedAt: new Date() } });
  // Message text may change (e.g. quantity) - keep open ones current.
  for (const n of open) {
    const d = desired.get(n.key);
    if (d && d.message !== n.message) await Notification.updateOne({ _id: n._id }, { $set: { message: d.message } });
  }
  return { created: toCreate.length, resolved: toResolve.length, active: desired.size };
}

/** Records an important administrative event for admins to see. */
export async function notifyAdmins(title, message, link = '') {
  try {
    await Notification.create({
      key: `ADMIN_ACTIVITY:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      type: 'ADMIN_ACTIVITY', severity: 'info', title, message, link, audience: ['admin'],
    });
  } catch (err) {
    console.error('[notifications] failed to notify admins:', err.message);
  }
}

/** Safe fire-and-wait wrapper for controllers. */
export async function refreshAlertsSafely() {
  try {
    await refreshInventoryAlerts();
  } catch (err) {
    console.error('[notifications] refresh failed:', err.message);
  }
}
