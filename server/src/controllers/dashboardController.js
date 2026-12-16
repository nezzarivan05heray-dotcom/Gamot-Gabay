import { Medicine, Batch, Supplier, StockTransaction, UserActivityLog, InventoryAdjustment, Notification } from '../models/index.js';
import { stockLookupStages, sellableCutoff } from '../services/inventoryService.js';
import { getSettings } from '../services/settingsService.js';
import { activityScope } from './logController.js';
import { DAY_MS, startOfDay } from '../utils/helpers.js';

const TZ = 'Asia/Manila';
const OUT_TYPES = ['STOCK_OUT', 'POS_SALE'];

// GET /api/dashboard  - every figure is computed live from MongoDB.
export async function getDashboard(req, res) {
  const settings = await getSettings();
  const cutoff = sellableCutoff();
  const window = Math.max(...settings.expiryAlertThresholds);
  const nearHorizon = new Date(cutoff.getTime() + window * DAY_MS);
  const days = Math.min(90, Math.max(7, parseInt(req.query.days, 10) || 30));
  const since = new Date(startOfDay().getTime() - (days - 1) * DAY_MS);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  const [
    stockRows, totalSuppliers, totalTransactions, nearExpiryBatches, expiredBatches,
    movement, monthTotals, expiryBuckets, recentTransactions, recentActivities, pendingAdjustments, unreadNotifications, topDispensed,
  ] = await Promise.all([
    Medicine.aggregate([{ $match: { is_archived: false } }, ...stockLookupStages(),
      { $project: { name: 1, strength: 1, category: 1, baseUnit: 1, minimumStockLevel: 1, availableQuantity: 1, stockStatus: 1, nearestExpiry: 1, medicineCode: 1 } }]),
    Supplier.countDocuments({ is_archived: false }),
    StockTransaction.countDocuments(),
    Batch.countDocuments({ status: 'active', remainingQuantity: { $gt: 0 }, expirationDate: { $gte: cutoff, $lte: nearHorizon } }),
    Batch.countDocuments({ status: 'active', remainingQuantity: { $gt: 0 }, expirationDate: { $lt: cutoff } }),
    StockTransaction.aggregate([
      { $match: { transactionDate: { $gte: since } } },
      {
        $group: {
          _id: { day: { $dateToString: { format: '%Y-%m-%d', date: '$transactionDate', timezone: TZ } } },
          stockIn: { $sum: { $cond: [{ $eq: ['$type', 'STOCK_IN'] }, '$quantity', 0] } },
          stockOut: { $sum: { $cond: [{ $in: ['$type', OUT_TYPES] }, '$quantity', 0] } },
          adjustments: { $sum: { $cond: [{ $in: ['$type', ['ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'DISPOSAL']] }, '$quantity', 0] } },
        },
      },
      { $sort: { '_id.day': 1 } },
    ]),
    StockTransaction.aggregate([
      { $match: { transactionDate: { $gte: monthStart } } },
      { $group: { _id: '$type', quantity: { $sum: '$quantity' }, count: { $sum: 1 }, value: { $sum: '$totalCost' } } },
    ]),
    Batch.aggregate([
      { $match: { status: 'active', remainingQuantity: { $gt: 0 } } },
      { $project: { remainingQuantity: 1, days: { $divide: [{ $subtract: ['$expirationDate', cutoff] }, DAY_MS] } } },
      {
        $bucket: {
          groupBy: '$days', boundaries: [-1e9, 0, 30, 60, 90, 1e9], default: 'other',
          output: { batches: { $sum: 1 }, quantity: { $sum: '$remainingQuantity' } },
        },
      },
    ]),
    StockTransaction.find().sort({ transactionDate: -1, _id: -1 }).limit(8)
      .populate('medicine', 'name strength baseUnit').populate('batch', 'lotNumber').populate('performedBy', 'fullName role').lean(),
    UserActivityLog.find(activityScope(req.user)).sort({ timestamp: -1 }).limit(8).lean(),
    InventoryAdjustment.countDocuments({ status: 'pending' }),
    Notification.countDocuments({ audience: req.user.role, isResolved: false, readBy: { $ne: req.user._id } }),
    StockTransaction.aggregate([
      { $match: { type: { $in: OUT_TYPES }, transactionDate: { $gte: since } } },
      { $group: { _id: '$medicine', quantity: { $sum: '$quantity' } } },
      { $sort: { quantity: -1 } }, { $limit: 5 },
      { $lookup: { from: 'medicines', localField: '_id', foreignField: '_id', as: 'm' } },
      { $project: { quantity: 1, name: { $first: '$m.name' }, strength: { $first: '$m.strength' }, baseUnit: { $first: '$m.baseUnit' } } },
    ]),
  ]);

  // Fill every day in the range so the chart has a continuous axis.
  const byDay = new Map(movement.map((m) => [m._id.day, m]));
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const series = [];
  for (let i = 0; i < days; i += 1) {
    const key = fmt.format(new Date(since.getTime() + i * DAY_MS));
    const m = byDay.get(key);
    series.push({ date: key, stockIn: m?.stockIn || 0, stockOut: m?.stockOut || 0, adjustments: m?.adjustments || 0 });
  }

  const categories = new Map();
  for (const r of stockRows) {
    const c = categories.get(r.category) || { category: r.category, medicines: 0, quantity: 0 };
    c.medicines += 1;
    c.quantity += r.availableQuantity;
    categories.set(r.category, c);
  }

  // Ordered array (object keys would reorder numerically).
  const bucketLabels = [[-1e9, 'Expired'], [0, '≤ 30 days'], [30, '31–60 days'], [60, '61–90 days'], [90, '> 90 days']];
  const expiry = bucketLabels.map(([k, label]) => {
    const b = expiryBuckets.find((x) => x._id === k);
    return { label, batches: b?.batches || 0, quantity: b?.quantity || 0 };
  });

  const totals = (type) => monthTotals.find((t) => t._id === type) || { quantity: 0, count: 0, value: 0 };
  const posMonth = totals('POS_SALE');
  const outMonth = totals('STOCK_OUT');

  res.json({
    success: true,
    data: {
      generatedAt: new Date(),
      summary: {
        totalMedicines: stockRows.length,
        totalAvailableStock: stockRows.reduce((s, r) => s + r.availableQuantity, 0),
        lowStock: stockRows.filter((r) => r.stockStatus === 'low_stock').length,
        outOfStock: stockRows.filter((r) => r.stockStatus === 'out_of_stock').length,
        nearExpiryBatches,
        expiredBatches,
        totalSuppliers,
        totalTransactions,
        pendingAdjustments,
        unreadNotifications,
      },
      thisMonth: {
        stockIn: totals('STOCK_IN'),
        stockOut: { quantity: outMonth.quantity + posMonth.quantity, count: outMonth.count + posMonth.count },
        disposal: totals('DISPOSAL'),
      },
      movement: series,
      categories: [...categories.values()].sort((a, b) => b.medicines - a.medicines),
      expiry,
      lowStockItems: stockRows.filter((r) => r.stockStatus !== 'in_stock')
        .sort((a, b) => a.availableQuantity / (a.minimumStockLevel || 1) - b.availableQuantity / (b.minimumStockLevel || 1)).slice(0, 8),
      topDispensed,
      recentTransactions,
      recentActivities,
      expiryThresholds: settings.expiryAlertThresholds,
      rangeDays: days,
    },
  });
}
