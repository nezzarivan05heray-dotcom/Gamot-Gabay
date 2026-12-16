import { PosTransaction, User } from '../models/index.js';
import { processPosDeduction } from '../services/inventoryService.js';
import { logActivity } from '../services/activityService.js';
import { refreshAlertsSafely } from '../services/notificationService.js';
import { ApiError } from '../utils/ApiError.js';
import { parsePagination } from '../utils/helpers.js';

async function handle(req, res, user, source) {
  const result = await processPosDeduction(user, { ...req.body, source });
  const { pos, duplicate } = result;
  if (!duplicate) {
    await logActivity({
      req, user, action: 'POS_DEDUCTION', module: 'Integrations',
      description: `${source} checkout ${pos.receiptNo} (request ${pos.requestId}): ${pos.items.map((i) => `${i.medicineName} x${i.quantity} ${i.unit}`).join('; ')}`,
      targetId: pos._id, targetModel: 'PosTransaction', newValues: { totalAmount: pos.totalAmount, items: pos.items.length },
    });
    await refreshAlertsSafely();
  }
  res.status(duplicate ? 200 : 201).json({
    success: true,
    duplicate,
    message: duplicate ? `Request ${pos.requestId} was already processed (receipt ${pos.receiptNo}). No stock was deducted again.` : `Checkout complete. Receipt ${pos.receiptNo}.`,
    data: pos,
  });
}

// POST /api/pos/checkout  (simulated POS inside Gamot Gabay - signed-in staff/admin)
export const posCheckout = (req, res) => handle(req, res, req.user, 'POS-SIMULATOR');

// POST /api/integrations/inventory/deduct  (external POS / EHR systems - API key auth)
export async function integrationDeduct(req, res) {
  // External calls are attributed to a dedicated service account for accountability.
  const serviceUser = await User.findOne({ username: 'integration.bot', isActive: true });
  if (!serviceUser) throw ApiError.forbidden('Integration service account is not configured or inactive');
  const source = req.headers['x-integration-source'] === 'EHR' ? 'EHR' : 'EXTERNAL-POS';
  return handle(req, res, serviceUser, source);
}

// GET /api/pos/transactions
export async function listPos(req, res) {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20 });
  const filter = { status: 'completed' };
  const [items, total] = await Promise.all([
    PosTransaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('processedBy', 'fullName role').lean(),
    PosTransaction.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}
