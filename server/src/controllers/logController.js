import mongoose from 'mongoose';
import { UserActivityLog, AuditLog, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeRegex, parsePagination, dateRange } from '../utils/helpers.js';
import { AUDIT_ACTIONS, ACTIVITY_MODULES } from '../config/constants.js';

// Viewer/Auditor scope: all inventory-related activity plus their own sign-in history.
const VIEWER_MODULES = ['Medicines', 'Batches', 'Stock-In', 'Stock-Out', 'Adjustments', 'Suppliers', 'Integrations', 'Reports', 'Notifications'];

export function activityScope(user) {
  if (user.role === 'admin') return {};
  if (user.role === 'staff') return { user: user._id };
  return { $or: [{ module: { $in: VIEWER_MODULES } }, { user: user._id }] };
}

export function buildActivityFilter(query, scope) {
  const { search, user, role, action, module, status, from, to } = query;
  const and = [scope];
  if (user && /^[a-f\d]{24}$/i.test(user)) and.push({ user: new mongoose.Types.ObjectId(String(user)) });
  if (['admin', 'staff', 'viewer', 'unknown'].includes(role)) and.push({ userRole: role });
  if (action) and.push({ action: String(action) });
  if (ACTIVITY_MODULES.includes(module)) and.push({ module });
  if (['success', 'failure'].includes(status)) and.push({ status });
  const range = dateRange(from, to);
  if (range) and.push({ timestamp: range });
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    and.push({ $or: [{ description: rx }, { userName: rx }, { action: rx }, { activityCode: rx }, { ipAddress: rx }] });
  }
  return { $and: and };
}

// GET /api/activity
export async function listActivity(req, res) {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25 });
  const filter = buildActivityFilter(req.query, activityScope(req.user));
  const sort = req.query.sort === 'oldest' ? { timestamp: 1, _id: 1 } : { timestamp: -1, _id: -1 };
  const [items, total, actions] = await Promise.all([
    UserActivityLog.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    UserActivityLog.countDocuments(filter),
    UserActivityLog.distinct('action', activityScope(req.user)),
  ]);
  res.json({ success: true, data: items, meta: { page, limit, total, pages: Math.ceil(total / limit), actions: actions.sort(), modules: ACTIVITY_MODULES } });
}

// GET /api/activity/:id
export async function getActivity(req, res) {
  const log = await UserActivityLog.findOne({ $and: [{ _id: req.params.id }, activityScope(req.user)] }).lean();
  if (!log) throw ApiError.notFound('Activity record not found');
  res.json({ success: true, data: log });
}

// GET /api/activity/user/:userId  (admin: individual user history; others: only themselves)
export async function userActivity(req, res) {
  const { userId } = req.params;
  if (req.user.role !== 'admin' && String(req.user._id) !== userId) throw ApiError.forbidden('You can only view your own activity history');
  const target = await User.findById(userId, 'fullName username role').lean();
  if (!target) throw ApiError.notFound('User not found');
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20 });
  const filter = buildActivityFilter({ ...req.query, user: userId }, {});
  const [items, total, byModule] = await Promise.all([
    UserActivityLog.find(filter).sort({ timestamp: -1 }).skip(skip).limit(limit).lean(),
    UserActivityLog.countDocuments(filter),
    UserActivityLog.aggregate([{ $match: { user: target._id } }, { $group: { _id: '$module', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
  ]);
  res.json({ success: true, data: items, meta: { page, limit, total, pages: Math.ceil(total / limit), user: target, byModule } });
}

export function buildAuditFilter(query) {
  const { search, action, medicine, batch, user, from, to } = query;
  const filter = {};
  if (action) {
    const acts = String(action).split(',').filter((a) => AUDIT_ACTIONS.includes(a));
    if (acts.length) filter.action = { $in: acts };
  }
  if (medicine && /^[a-f\d]{24}$/i.test(medicine)) filter.medicine = medicine;
  if (batch && /^[a-f\d]{24}$/i.test(batch)) filter.batch = batch;
  if (user && /^[a-f\d]{24}$/i.test(user)) filter.user = user;
  const range = dateRange(from, to);
  if (range) filter.timestamp = range;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ medicineName: rx }, { lotNumber: rx }, { userName: rx }, { reason: rx }, { referenceNo: rx }];
  }
  return filter;
}

// GET /api/audit-logs
export async function listAudit(req, res) {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25 });
  const filter = buildAuditFilter(req.query);
  const sort = req.query.sort === 'oldest' ? { timestamp: 1, _id: 1 } : { timestamp: -1, _id: -1 };
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, meta: { page, limit, total, pages: Math.ceil(total / limit), actions: AUDIT_ACTIONS } });
}

// GET /api/audit-logs/:id
export async function getAudit(req, res) {
  const log = await AuditLog.findById(req.params.id).populate('medicine', 'medicineCode name strength').populate('batch', 'batchCode lotNumber expirationDate').lean();
  if (!log) throw ApiError.notFound('Audit record not found');
  res.json({ success: true, data: log });
}
