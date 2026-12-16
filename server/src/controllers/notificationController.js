import { Notification } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { parsePagination } from '../utils/helpers.js';
import { refreshInventoryAlerts } from '../services/notificationService.js';
import { logActivity } from '../services/activityService.js';
import { NOTIFICATION_TYPES } from '../config/constants.js';

const scopeFor = (user) => ({ audience: user.role });

// GET /api/notifications?status=unread|read|all&type=&resolved=false
export async function listNotifications(req, res) {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20 });
  const filter = { ...scopeFor(req.user) };
  if (req.query.resolved !== 'all') filter.isResolved = req.query.resolved === 'true';
  if (req.query.status === 'unread') filter.readBy = { $ne: req.user._id };
  if (req.query.status === 'read') filter.readBy = req.user._id;
  if (NOTIFICATION_TYPES.includes(req.query.type)) filter.type = req.query.type;
  const unreadFilter = { ...scopeFor(req.user), isResolved: false, readBy: { $ne: req.user._id } };
  const [items, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments(unreadFilter),
  ]);
  const data = items.map(({ readBy, ...n }) => ({ ...n, isRead: readBy.some((id) => String(id) === String(req.user._id)) }));
  res.json({ success: true, data, meta: { page, limit, total, pages: Math.ceil(total / limit), unread } });
}

// GET /api/notifications/unread-count
export async function unreadCount(req, res) {
  const unread = await Notification.countDocuments({ ...scopeFor(req.user), isResolved: false, readBy: { $ne: req.user._id } });
  res.json({ success: true, data: { unread } });
}

// PATCH /api/notifications/:id/read  and  /unread
export const setRead = (read) => async (req, res) => {
  const n = await Notification.findOneAndUpdate(
    { _id: req.params.id, ...scopeFor(req.user) },
    read ? { $addToSet: { readBy: req.user._id } } : { $pull: { readBy: req.user._id } },
    { returnDocument: 'after' },
  );
  if (!n) throw ApiError.notFound('Notification not found');
  res.json({ success: true, message: read ? 'Marked as read' : 'Marked as unread' });
};

// PATCH /api/notifications/read-all
export async function readAll(req, res) {
  const r = await Notification.updateMany({ ...scopeFor(req.user), isResolved: false, readBy: { $ne: req.user._id } }, { $addToSet: { readBy: req.user._id } });
  res.json({ success: true, message: `${r.modifiedCount} notification(s) marked as read` });
}

// POST /api/notifications/refresh  (admin: re-run alert detection now)
export async function refreshNow(req, res) {
  const result = await refreshInventoryAlerts();
  await logActivity({ req, action: 'ALERTS_REFRESHED', module: 'Notifications', description: `Re-ran alert checks: ${result.created} new, ${result.resolved} resolved, ${result.active} active` });
  res.json({ success: true, message: 'Alerts refreshed', data: result });
}
