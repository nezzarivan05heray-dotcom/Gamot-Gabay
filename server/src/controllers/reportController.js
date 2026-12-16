import mongoose from 'mongoose';
import { Medicine, Batch, StockTransaction, InventoryAdjustment, Supplier, UserActivityLog, AuditLog } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { stockLookupStages, sellableCutoff, expiryStatus } from '../services/inventoryService.js';
import { getSettings } from '../services/settingsService.js';
import { logActivity } from '../services/activityService.js';
import { activityScope, buildActivityFilter, buildAuditFilter } from './logController.js';
import { escapeRegex, dateRange, toCSV, DAY_MS, daysUntil } from '../utils/helpers.js';
import { CATEGORIES } from '../config/constants.js';

const MAX_ROWS = 5000;
const SUMMABLE = new Set(['availableQuantity', 'expiredQuantity', 'quantity', 'totalCost', 'remainingQuantity', 'valueAtCost',
  'releasedInPeriod', 'deliveries', 'unitsDelivered', 'quantityChanged', 'activeBatches']);
const ALL = ['admin', 'staff', 'viewer'];
const OVERSIGHT = ['admin', 'viewer'];
const d = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '');
const dt = (v) => (v ? new Date(v).toISOString().replace('T', ' ').slice(0, 19) : '');
const oid = (v) => (v && /^[a-f\d]{24}$/i.test(v) ? new mongoose.Types.ObjectId(String(v)) : null);

async function medicineStockRows(q, extraMatch = []) {
  const match = { is_archived: false };
  if (CATEGORIES.includes(q.category)) match.category = q.category;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    match.$or = [{ name: rx }, { genericName: rx }, { brandName: rx }, { medicineCode: rx }];
  }
  return Medicine.aggregate([{ $match: match }, ...stockLookupStages(), ...extraMatch, { $sort: { name: 1 } }, { $limit: MAX_ROWS }]);
}

const stockColumns = [
  { key: 'medicineCode', label: 'Code' }, { key: 'name', label: 'Medicine' }, { key: 'genericName', label: 'Generic Name' },
  { key: 'strength', label: 'Strength' }, { key: 'category', label: 'Category' }, { key: 'availableQuantity', label: 'Available Qty', numeric: true },
  { key: 'expiredQuantity', label: 'Expired Qty (blocked)', numeric: true }, { key: 'baseUnit', label: 'Unit' },
  { key: 'minimumStockLevel', label: 'Min. Level', numeric: true }, { key: 'stockStatusLabel', label: 'Status' },
  { key: 'nearestExpiry', label: 'Nearest Expiry' }, { key: 'activeBatches', label: 'Batches', numeric: true },
];
const STATUS_LABEL = { in_stock: 'In stock', low_stock: 'Low stock', out_of_stock: 'Out of stock' };
const mapStock = (r) => ({ ...r, stockStatusLabel: STATUS_LABEL[r.stockStatus], nearestExpiry: d(r.nearestExpiry) });

async function transactionRows(q, types) {
  const filter = { type: { $in: types } };
  const range = dateRange(q.from, q.to);
  if (range) filter.transactionDate = range;
  if (oid(q.supplier)) filter.supplier = oid(q.supplier);
  if (oid(q.user)) filter.performedBy = oid(q.user);
  if (q.search || CATEGORIES.includes(q.category)) {
    const m = {};
    if (q.search) {
      const rx = new RegExp(escapeRegex(q.search), 'i');
      m.$or = [{ name: rx }, { genericName: rx }];
    }
    if (CATEGORIES.includes(q.category)) m.category = q.category;
    const meds = await Medicine.find(m, '_id').lean();
    filter.medicine = { $in: meds.map((x) => x._id) };
  }
  const rows = await StockTransaction.find(filter).sort({ transactionDate: -1 }).limit(MAX_ROWS)
    .populate('medicine', 'name strength category baseUnit').populate('batch', 'lotNumber expirationDate')
    .populate('supplier', 'name').populate('performedBy', 'fullName').lean();
  return rows.map((t) => ({
    date: dt(t.transactionDate), referenceNo: t.referenceNo, type: t.type,
    medicine: t.medicine ? `${t.medicine.name} ${t.medicine.strength}` : '', category: t.medicine?.category,
    lotNumber: t.batch?.lotNumber, expirationDate: d(t.batch?.expirationDate),
    entered: t.unitQuantity ? `${t.unitQuantity} ${t.unit}` : '', quantity: t.quantity, baseUnit: t.medicine?.baseUnit,
    previousQuantity: t.previousQuantity, newQuantity: t.newQuantity, supplier: t.supplier?.name || '',
    totalCost: t.totalCost, method: t.rotationMethod || '', recipient: t.recipient || '', performedBy: t.performedBy?.fullName, remarks: t.remarks,
  }));
}

const txnCols = (extra) => [
  { key: 'date', label: 'Date' }, { key: 'referenceNo', label: 'Reference' }, { key: 'medicine', label: 'Medicine' },
  { key: 'lotNumber', label: 'Lot No.' }, { key: 'expirationDate', label: 'Expiry' }, { key: 'entered', label: 'Entered As' },
  { key: 'quantity', label: 'Base Qty', numeric: true }, { key: 'baseUnit', label: 'Unit' },
  { key: 'previousQuantity', label: 'Before', numeric: true }, { key: 'newQuantity', label: 'After', numeric: true },
  ...extra, { key: 'performedBy', label: 'Performed By' },
];

async function batchExpiryRows(q, mode) {
  const settings = await getSettings();
  const cutoff = sellableCutoff();
  const window = Math.max(...settings.expiryAlertThresholds);
  const filter = { status: 'active', remainingQuantity: { $gt: 0 } };
  filter.expirationDate = mode === 'expired'
    ? { $lt: cutoff }
    : { $gte: cutoff, $lte: new Date(cutoff.getTime() + (Number(q.days) || window) * DAY_MS) };
  if (oid(q.supplier)) filter.supplier = oid(q.supplier);
  const medMatch = { is_archived: false };
  if (CATEGORIES.includes(q.category)) medMatch.category = q.category;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    medMatch.$or = [{ name: rx }, { genericName: rx }];
  }
  const meds = await Medicine.find(medMatch, '_id').lean();
  filter.medicine = { $in: meds.map((m) => m._id) };
  const rows = await Batch.find(filter).sort({ expirationDate: 1 }).limit(MAX_ROWS)
    .populate('medicine', 'medicineCode name strength category baseUnit').populate('supplier', 'name').lean();
  return rows.map((b) => {
    const ex = expiryStatus(b.expirationDate, settings.expiryAlertThresholds);
    return {
      batchCode: b.batchCode, medicine: `${b.medicine?.name} ${b.medicine?.strength}`, category: b.medicine?.category,
      lotNumber: b.lotNumber, expirationDate: d(b.expirationDate), daysToExpiry: ex.days, tier: ex.tier ? `≤ ${ex.tier} days` : 'Expired',
      remainingQuantity: b.remainingQuantity, baseUnit: b.medicine?.baseUnit, supplier: b.supplier?.name || '',
      valueAtCost: +((b.unitCost || 0) * b.remainingQuantity).toFixed(2), dateReceived: d(b.dateReceived),
    };
  });
}
const expiryCols = [
  { key: 'batchCode', label: 'Batch' }, { key: 'medicine', label: 'Medicine' }, { key: 'category', label: 'Category' },
  { key: 'lotNumber', label: 'Lot No.' }, { key: 'expirationDate', label: 'Expiry Date' }, { key: 'daysToExpiry', label: 'Days Left', numeric: true },
  { key: 'tier', label: 'Alert Tier' }, { key: 'remainingQuantity', label: 'Remaining', numeric: true }, { key: 'baseUnit', label: 'Unit' },
  { key: 'valueAtCost', label: 'Value at Cost (₱)', numeric: true }, { key: 'supplier', label: 'Supplier' },
];

export const REPORTS = {
  inventory: {
    title: 'Current Inventory Report', roles: ALL, filters: ['search', 'category'], columns: stockColumns,
    run: async (q) => (await medicineStockRows(q)).map(mapStock),
  },
  'stock-in': {
    title: 'Stock-In Report', roles: ALL, filters: ['from', 'to', 'search', 'category', 'supplier', 'user'],
    columns: txnCols([{ key: 'supplier', label: 'Supplier' }, { key: 'totalCost', label: 'Cost (₱)', numeric: true }]),
    run: (q) => transactionRows(q, ['STOCK_IN']),
  },
  'stock-out': {
    title: 'Stock-Out Report', roles: ALL, filters: ['from', 'to', 'search', 'category', 'user'],
    columns: txnCols([{ key: 'type', label: 'Type' }, { key: 'method', label: 'Rotation' }, { key: 'recipient', label: 'Recipient' }]),
    run: (q) => transactionRows(q, ['STOCK_OUT', 'POS_SALE']),
  },
  'low-stock': {
    title: 'Low-Stock Report', roles: ALL, filters: ['search', 'category'], columns: stockColumns,
    run: async (q) => (await medicineStockRows(q, [{ $match: { stockStatus: 'low_stock' } }])).map(mapStock),
  },
  'out-of-stock': {
    title: 'Out-of-Stock Report', roles: ALL, filters: ['search', 'category'], columns: stockColumns,
    run: async (q) => (await medicineStockRows(q, [{ $match: { stockStatus: 'out_of_stock' } }])).map(mapStock),
  },
  'near-expiry': {
    title: 'Near-Expiry Report', roles: ALL, filters: ['search', 'category', 'supplier', 'days'], columns: expiryCols,
    run: (q) => batchExpiryRows(q, 'near'),
  },
  expired: {
    title: 'Expired Medicines Report', roles: ALL, filters: ['search', 'category', 'supplier'], columns: expiryCols,
    run: (q) => batchExpiryRows(q, 'expired'),
  },
  'slow-moving': {
    title: 'Slow-Moving Inventory Report', roles: ALL, filters: ['search', 'category', 'days'],
    columns: [
      { key: 'medicineCode', label: 'Code' }, { key: 'name', label: 'Medicine' }, { key: 'strength', label: 'Strength' },
      { key: 'category', label: 'Category' }, { key: 'availableQuantity', label: 'On Hand', numeric: true }, { key: 'baseUnit', label: 'Unit' },
      { key: 'releasedInPeriod', label: 'Released in Period', numeric: true }, { key: 'lastReleased', label: 'Last Released' },
      { key: 'daysSinceLastRelease', label: 'Days Since Release', numeric: true }, { key: 'nearestExpiry', label: 'Nearest Expiry' },
    ],
    run: async (q) => {
      const settings = await getSettings();
      const days = Number(q.days) || settings.slowMovingDays;
      const since = new Date(Date.now() - days * DAY_MS);
      const meds = await medicineStockRows(q, [{ $match: { availableQuantity: { $gt: 0 } } }]);
      const out = await StockTransaction.aggregate([
        { $match: { type: { $in: ['STOCK_OUT', 'POS_SALE'] } } },
        { $group: { _id: '$medicine', last: { $max: '$transactionDate' }, inPeriod: { $sum: { $cond: [{ $gte: ['$transactionDate', since] }, '$quantity', 0] } } } },
      ]);
      const map = new Map(out.map((o) => [String(o._id), o]));
      return meds.map((m) => {
        const o = map.get(String(m._id));
        return {
          ...m, releasedInPeriod: o?.inPeriod || 0, lastReleased: o ? d(o.last) : 'Never',
          daysSinceLastRelease: o ? -daysUntil(o.last) : null, nearestExpiry: d(m.nearestExpiry),
        };
      }).filter((m) => m.releasedInPeriod === 0 || m.releasedInPeriod < m.availableQuantity * 0.1)
        .sort((a, b) => a.releasedInPeriod - b.releasedInPeriod);
    },
  },
  adjustments: {
    title: 'Inventory Adjustment Report', roles: ALL, filters: ['from', 'to', 'status', 'user'],
    columns: [
      { key: 'date', label: 'Requested' }, { key: 'adjustmentCode', label: 'Reference' }, { key: 'medicine', label: 'Medicine' },
      { key: 'lotNumber', label: 'Lot No.' }, { key: 'direction', label: 'Direction' }, { key: 'quantity', label: 'Qty', numeric: true },
      { key: 'reason', label: 'Reason' }, { key: 'explanation', label: 'Explanation' }, { key: 'quantityBefore', label: 'Before', numeric: true },
      { key: 'quantityAfter', label: 'After', numeric: true }, { key: 'status', label: 'Status' }, { key: 'requestedBy', label: 'Requested By' },
      { key: 'reviewedBy', label: 'Reviewed By' }, { key: 'reviewedAt', label: 'Reviewed' },
    ],
    run: async (q) => {
      const filter = {};
      const range = dateRange(q.from, q.to);
      if (range) filter.createdAt = range;
      if (['pending', 'approved', 'rejected'].includes(q.status)) filter.status = q.status;
      if (oid(q.user)) filter.requestedBy = oid(q.user);
      const rows = await InventoryAdjustment.find(filter).sort({ createdAt: -1 }).limit(MAX_ROWS)
        .populate('medicine', 'name strength').populate('batch', 'lotNumber').populate('requestedBy', 'fullName').populate('reviewedBy', 'fullName').lean();
      return rows.map((a) => ({
        date: dt(a.createdAt), adjustmentCode: a.adjustmentCode, medicine: `${a.medicine?.name} ${a.medicine?.strength}`, lotNumber: a.batch?.lotNumber,
        direction: a.isDisposal ? 'disposal' : a.direction, quantity: a.quantity, reason: a.reason, explanation: a.explanation,
        quantityBefore: a.quantityBefore, quantityAfter: a.quantityAfter, status: a.status, requestedBy: a.requestedBy?.fullName,
        reviewedBy: a.reviewedBy?.fullName || '', reviewedAt: dt(a.reviewedAt),
      }));
    },
  },
  suppliers: {
    title: 'Supplier Report', roles: OVERSIGHT, filters: ['from', 'to', 'search'],
    columns: [
      { key: 'supplierCode', label: 'Code' }, { key: 'name', label: 'Supplier' }, { key: 'contactPerson', label: 'Contact' },
      { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email' }, { key: 'medicines', label: 'Medicines Supplied', numeric: true },
      { key: 'deliveries', label: 'Deliveries', numeric: true }, { key: 'unitsDelivered', label: 'Units Delivered', numeric: true },
      { key: 'totalCost', label: 'Purchases (₱)', numeric: true }, { key: 'lastDelivery', label: 'Last Delivery' }, { key: 'status', label: 'Status' },
    ],
    run: async (q) => {
      const filter = {};
      if (q.search) {
        const rx = new RegExp(escapeRegex(q.search), 'i');
        filter.$or = [{ name: rx }, { contactPerson: rx }];
      }
      const sups = await Supplier.find(filter).sort({ name: 1 }).lean();
      const match = { type: 'STOCK_IN', supplier: { $ne: null } };
      const range = dateRange(q.from, q.to);
      if (range) match.transactionDate = range;
      const [stats, meds] = await Promise.all([
        StockTransaction.aggregate([{ $match: match }, { $group: { _id: '$supplier', deliveries: { $sum: 1 }, units: { $sum: '$quantity' }, cost: { $sum: '$totalCost' }, last: { $max: '$transactionDate' } } }]),
        Medicine.aggregate([{ $unwind: '$suppliers' }, { $group: { _id: '$suppliers', n: { $sum: 1 } } }]),
      ]);
      const sm = new Map(stats.map((s) => [String(s._id), s]));
      const mm = new Map(meds.map((m) => [String(m._id), m.n]));
      return sups.map((s) => {
        const st = sm.get(String(s._id));
        return {
          supplierCode: s.supplierCode, name: s.name, contactPerson: s.contactPerson, phone: s.phone, email: s.email,
          medicines: mm.get(String(s._id)) || 0, deliveries: st?.deliveries || 0, unitsDelivered: st?.units || 0,
          totalCost: +(st?.cost || 0).toFixed(2), lastDelivery: d(st?.last), status: s.is_archived ? 'Archived' : 'Active',
        };
      });
    },
  },
  'user-activity': {
    title: 'User Activity Report', roles: ALL, filters: ['from', 'to', 'search', 'user', 'role', 'module'],
    columns: [
      { key: 'timestamp', label: 'Date & Time' }, { key: 'userName', label: 'User' }, { key: 'userRole', label: 'Role' },
      { key: 'module', label: 'Module' }, { key: 'action', label: 'Action' }, { key: 'description', label: 'Description' },
      { key: 'status', label: 'Result' }, { key: 'ipAddress', label: 'IP Address' },
    ],
    run: async (q, user) => {
      const rows = await UserActivityLog.find(buildActivityFilter(q, activityScope(user))).sort({ timestamp: -1 }).limit(MAX_ROWS).lean();
      return rows.map((r) => ({ ...r, timestamp: dt(r.timestamp) }));
    },
  },
  audit: {
    title: 'Inventory Audit Report', roles: OVERSIGHT, filters: ['from', 'to', 'search', 'user', 'action'],
    columns: [
      { key: 'timestamp', label: 'Date & Time' }, { key: 'userName', label: 'User' }, { key: 'userRole', label: 'Role' },
      { key: 'action', label: 'Action' }, { key: 'medicineName', label: 'Medicine' }, { key: 'lotNumber', label: 'Lot No.' },
      { key: 'quantityChanged', label: 'Qty Change', numeric: true }, { key: 'previousQuantity', label: 'Before', numeric: true },
      { key: 'newQuantity', label: 'After', numeric: true }, { key: 'reason', label: 'Reason' }, { key: 'referenceNo', label: 'Reference' },
    ],
    run: async (q) => {
      const rows = await AuditLog.find(buildAuditFilter(q)).sort({ timestamp: -1 }).limit(MAX_ROWS).lean();
      return rows.map((r) => ({ ...r, timestamp: dt(r.timestamp) }));
    },
  },
};

// GET /api/reports - catalog of reports available to the current role
export function listReports(req, res) {
  const data = Object.entries(REPORTS)
    .filter(([, r]) => r.roles.includes(req.user.role))
    .map(([key, r]) => ({ key, title: r.title, filters: r.filters }));
  res.json({ success: true, data });
}

// GET /api/reports/:type?format=csv
export async function runReport(req, res) {
  const def = REPORTS[req.params.type];
  if (!def) throw ApiError.notFound('Unknown report');
  if (!def.roles.includes(req.user.role)) throw ApiError.forbidden('You do not have access to this report');
  let rows = await def.run(req.query, req.user);

  const sortKey = String(req.query.sort || '');
  const desc = sortKey.startsWith('-');
  const key = desc ? sortKey.slice(1) : sortKey;
  if (def.columns.some((c) => c.key === key)) {
    rows = [...rows].sort((a, b) => {
      const x = a[key] ?? '';
      const y = b[key] ?? '';
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
      return desc ? -r : r;
    });
  }

  const filtersUsed = Object.fromEntries(Object.entries(req.query).filter(([k, v]) => v && k !== 'format'));
  if (req.query.format === 'csv') {
    await logActivity({ req, action: 'REPORT_EXPORTED', module: 'Reports', description: `Exported ${def.title} to CSV (${rows.length} rows)`, newValues: filtersUsed });
    const csv = toCSV(def.columns, rows);
    const name = `gamot-gabay_${req.params.type}_${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    return res.send(`\uFEFF${csv}`);
  }
  await logActivity({ req, action: 'REPORT_GENERATED', module: 'Reports', description: `Generated ${def.title} (${rows.length} rows)`, newValues: filtersUsed });
  const totals = {};
  for (const c of def.columns.filter((col) => SUMMABLE.has(col.key))) totals[c.key] = rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);
  res.json({ success: true, data: { key: req.params.type, title: def.title, columns: def.columns, rows, totals, generatedAt: new Date(), count: rows.length, truncated: rows.length >= MAX_ROWS } });
}
