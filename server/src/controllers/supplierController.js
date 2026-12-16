import { Supplier, Medicine, Batch, StockTransaction, nextSequence } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logActivity, diff } from '../services/activityService.js';
import { escapeRegex, parsePagination, parseSort } from '../utils/helpers.js';

const FIELDS = ['name', 'contactPerson', 'phone', 'email', 'address', 'notes'];

// GET /api/suppliers
export async function listSuppliers(req, res) {
  const { search, archived } = req.query;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25 });
  const filter = { is_archived: archived === 'true' };
  if (archived === 'all') delete filter.is_archived;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { contactPerson: rx }, { email: rx }, { supplierCode: rx }, { phone: rx }];
  }
  const sort = parseSort(req.query.sort, ['name', 'contactPerson', 'createdAt', 'supplierCode'], { name: 1 });
  const [items, total] = await Promise.all([
    Supplier.find(filter).collation({ locale: 'en' }).sort(sort).skip(skip).limit(limit).lean(),
    Supplier.countDocuments(filter),
  ]);
  // Attach live counts (medicines supplied, deliveries) to each supplier.
  const ids = items.map((s) => s._id);
  const [medCounts, deliveryStats] = await Promise.all([
    Medicine.aggregate([{ $match: { suppliers: { $in: ids } } }, { $unwind: '$suppliers' }, { $match: { suppliers: { $in: ids } } }, { $group: { _id: '$suppliers', n: { $sum: 1 } } }]),
    StockTransaction.aggregate([
      { $match: { supplier: { $in: ids }, type: 'STOCK_IN' } },
      { $group: { _id: '$supplier', deliveries: { $sum: 1 }, totalCost: { $sum: '$totalCost' }, lastDelivery: { $max: '$transactionDate' } } },
    ]),
  ]);
  const mc = new Map(medCounts.map((m) => [String(m._id), m.n]));
  const ds = new Map(deliveryStats.map((d) => [String(d._id), d]));
  const data = items.map((s) => ({
    ...s,
    medicineCount: mc.get(String(s._id)) || 0,
    deliveries: ds.get(String(s._id))?.deliveries || 0,
    totalPurchases: ds.get(String(s._id))?.totalCost || 0,
    lastDelivery: ds.get(String(s._id))?.lastDelivery || null,
  }));
  res.json({ success: true, data, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}

// GET /api/suppliers/:id  (with supplied medicines and transaction history)
export async function getSupplier(req, res) {
  const supplier = await Supplier.findById(req.params.id).populate('createdBy', 'fullName').lean();
  if (!supplier) throw ApiError.notFound('Supplier not found');
  const [medicines, transactions, batches] = await Promise.all([
    Medicine.find({ suppliers: supplier._id }, 'medicineCode name strength dosageForm category is_archived').sort({ name: 1 }).lean(),
    StockTransaction.find({ supplier: supplier._id }).sort({ transactionDate: -1 }).limit(100)
      .populate('medicine', 'name strength baseUnit').populate('batch', 'lotNumber batchCode expirationDate').populate('performedBy', 'fullName').lean(),
    Batch.countDocuments({ supplier: supplier._id }),
  ]);
  const totalPurchases = transactions.reduce((s, t) => s + (t.totalCost || 0), 0);
  res.json({ success: true, data: { ...supplier, medicines, transactions, batchCount: batches, totalPurchases } });
}

// POST /api/suppliers
export async function createSupplier(req, res) {
  const exists = await Supplier.findOne({ name: req.body.name }).collation({ locale: 'en', strength: 2 }).lean();
  if (exists) throw ApiError.conflict('A supplier with this name already exists', [{ field: 'name', message: 'Supplier name already exists' }]);
  const supplierCode = await nextSequence('supplier', 'SUP', 4);
  const supplier = await Supplier.create({ ...req.body, supplierCode, createdBy: req.user._id, updatedBy: req.user._id });
  await logActivity({
    req, action: 'SUPPLIER_CREATED', module: 'Suppliers', description: `Added supplier ${supplier.name} (${supplierCode})`,
    targetId: supplier._id, targetModel: 'Supplier', newValues: req.body,
  });
  res.status(201).json({ success: true, message: 'Supplier added', data: supplier });
}

// PUT /api/suppliers/:id
export async function updateSupplier(req, res) {
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) throw ApiError.notFound('Supplier not found');
  if (req.body.name && req.body.name.toLowerCase() !== supplier.name.toLowerCase()) {
    const exists = await Supplier.findOne({ name: req.body.name, _id: { $ne: supplier._id } }).collation({ locale: 'en', strength: 2 }).lean();
    if (exists) throw ApiError.conflict('A supplier with this name already exists', [{ field: 'name', message: 'Supplier name already exists' }]);
  }
  const before = supplier.toObject();
  for (const f of FIELDS) if (req.body[f] !== undefined) supplier[f] = req.body[f];
  supplier.updatedBy = req.user._id;
  await supplier.save();
  const { previous, next, changed } = diff(before, supplier.toObject(), FIELDS);
  if (changed.length) {
    await logActivity({
      req, action: 'SUPPLIER_UPDATED', module: 'Suppliers', description: `Updated supplier ${supplier.name}: ${changed.join(', ')}`,
      targetId: supplier._id, targetModel: 'Supplier', previousValues: previous, newValues: next,
    });
  }
  res.json({ success: true, message: changed.length ? 'Supplier updated' : 'No changes detected', data: supplier });
}

// PATCH /api/suppliers/:id/archive  and  /restore
export const setSupplierArchived = (archive) => async (req, res) => {
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) throw ApiError.notFound('Supplier not found');
  if (supplier.is_archived === archive) throw ApiError.badRequest(`Supplier is already ${archive ? 'archived' : 'active'}`);
  supplier.is_archived = archive;
  supplier.archivedAt = archive ? new Date() : null;
  supplier.updatedBy = req.user._id;
  await supplier.save();
  await logActivity({
    req, action: archive ? 'SUPPLIER_ARCHIVED' : 'SUPPLIER_RESTORED', module: 'Suppliers',
    description: `${archive ? 'Archived' : 'Restored'} supplier ${supplier.name}`,
    targetId: supplier._id, targetModel: 'Supplier', previousValues: { is_archived: !archive }, newValues: { is_archived: archive },
  });
  res.json({ success: true, message: `Supplier ${archive ? 'archived' : 'restored'}`, data: supplier });
};
