import { User, Session, UserActivityLog } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logActivity, diff } from '../services/activityService.js';
import { notifyAdmins } from '../services/notificationService.js';
import { escapeRegex, parsePagination, parseSort } from '../utils/helpers.js';
import { ROLE_LABELS } from '../config/constants.js';

const withLabel = (u) => ({ ...(u.toJSON ? u.toJSON() : u), roleLabel: ROLE_LABELS[u.role] });

async function ensureNotLastAdmin(user, nextRole, nextActive) {
  const losingAdmin = user.role === 'admin' && (nextRole !== 'admin' || nextActive === false);
  if (!losingAdmin) return;
  const admins = await User.countDocuments({ role: 'admin', isActive: true, _id: { $ne: user._id } });
  if (admins === 0) throw ApiError.badRequest('At least one active administrator must remain');
}

// GET /api/users
export async function listUsers(req, res) {
  const { search, role, status } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ fullName: rx }, { email: rx }, { username: rx }];
  }
  if (['admin', 'staff', 'viewer'].includes(role)) filter.role = role;
  if (status === 'active') filter.isActive = true;
  if (status === 'inactive') filter.isActive = false;
  if (status === 'locked') filter.lockUntil = { $gt: new Date() };
  const sort = parseSort(req.query.sort, ['fullName', 'username', 'role', 'createdAt', 'lastLoginAt']);
  const [items, total] = await Promise.all([
    User.find(filter).sort(sort).skip(skip).limit(limit).populate('createdBy', 'fullName username'),
    User.countDocuments(filter),
  ]);
  res.json({ success: true, data: items.map(withLabel), meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}

// GET /api/users/:id
export async function getUser(req, res) {
  const user = await User.findById(req.params.id).populate('createdBy', 'fullName username').populate('updatedBy', 'fullName username');
  if (!user) throw ApiError.notFound('User not found');
  const [activityCount, lastActivity] = await Promise.all([
    UserActivityLog.countDocuments({ user: user._id }),
    UserActivityLog.findOne({ user: user._id }).sort({ timestamp: -1 }).lean(),
  ]);
  res.json({ success: true, data: { ...withLabel(user), activityCount, lastActivityAt: lastActivity?.timestamp || null } });
}

// POST /api/users  (admin-controlled account registration)
export async function createUser(req, res) {
  const { fullName, email, username, password, role } = req.body;
  const clash = await User.findOne({ $or: [{ email }, { username }] }).lean();
  if (clash) {
    const field = clash.email === email ? 'email' : 'username';
    throw ApiError.conflict(`That ${field} is already registered`, [{ field, message: `This ${field} is already in use` }]);
  }
  const user = new User({ fullName, email, username, role, createdBy: req.user._id, updatedBy: req.user._id, mustChangePassword: true });
  await user.setPassword(password);
  await user.save();
  await logActivity({
    req, action: 'USER_CREATED', module: 'Users', description: `Created ${ROLE_LABELS[role]} account @${username}`,
    targetId: user._id, targetModel: 'User', newValues: { fullName, email, username, role },
  });
  await notifyAdmins('New user account', `${req.user.fullName} created the ${ROLE_LABELS[role]} account for ${fullName} (@${username}).`, `/users/${user._id}`);
  res.status(201).json({ success: true, message: 'Account created. The user will be asked to change the password on first sign-in.', data: withLabel(user) });
}

// PUT /api/users/:id
export async function updateUser(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  const { fullName, email, username, role } = req.body;

  if (role && String(user._id) === String(req.user._id) && role !== user.role) {
    throw ApiError.forbidden('You cannot change your own role');
  }
  if (role) await ensureNotLastAdmin(user, role, user.isActive);
  if (email || username) {
    const or = [];
    if (email) or.push({ email });
    if (username) or.push({ username });
    const clash = await User.findOne({ _id: { $ne: user._id }, $or: or }).lean();
    if (clash) {
      const field = email && clash.email === email ? 'email' : 'username';
      throw ApiError.conflict(`That ${field} is already registered`, [{ field, message: `This ${field} is already in use` }]);
    }
  }

  const before = user.toObject();
  if (fullName !== undefined) user.fullName = fullName;
  if (email !== undefined) user.email = email;
  if (username !== undefined) user.username = username;
  if (role !== undefined) user.role = role;
  user.updatedBy = req.user._id;
  await user.save();

  const { previous, next, changed } = diff(before, user.toObject(), ['fullName', 'email', 'username', 'role']);
  if (changed.length) {
    await logActivity({
      req, action: 'USER_UPDATED', module: 'Users', description: `Updated @${user.username}: ${changed.join(', ')}`,
      targetId: user._id, targetModel: 'User', previousValues: previous, newValues: next,
    });
    if (changed.includes('role')) {
      await logActivity({
        req, action: 'ROLE_CHANGED', module: 'Users', description: `Changed role of @${user.username} from ${before.role} to ${user.role}`,
        targetId: user._id, targetModel: 'User', previousValues: { role: before.role }, newValues: { role: user.role },
      });
      // Force re-login so the new permissions apply immediately.
      await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokeReason: 'admin' } });
      await notifyAdmins('Role changed', `${req.user.fullName} changed @${user.username}'s role to ${ROLE_LABELS[user.role]}.`, `/users/${user._id}`);
    }
  }
  res.json({ success: true, message: 'User updated', data: withLabel(user) });
}

// PATCH /api/users/:id/status
export async function setUserStatus(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  const { isActive } = req.body;
  if (String(user._id) === String(req.user._id)) throw ApiError.forbidden('You cannot deactivate your own account');
  if (user.isActive === isActive) {
    return res.json({ success: true, message: `Account is already ${isActive ? 'active' : 'inactive'}`, data: withLabel(user) });
  }
  await ensureNotLastAdmin(user, user.role, isActive);
  user.isActive = isActive;
  user.updatedBy = req.user._id;
  if (isActive) {
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
  }
  await user.save();
  if (!isActive) {
    await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokeReason: 'deactivated' } });
  }
  await logActivity({
    req, action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', module: 'Users',
    description: `${isActive ? 'Activated' : 'Deactivated'} account @${user.username}`,
    targetId: user._id, targetModel: 'User', previousValues: { isActive: !isActive }, newValues: { isActive },
  });
  await notifyAdmins(`Account ${isActive ? 'activated' : 'deactivated'}`, `${req.user.fullName} ${isActive ? 'activated' : 'deactivated'} @${user.username}.`, `/users/${user._id}`);
  res.json({ success: true, message: `Account ${isActive ? 'activated' : 'deactivated'}`, data: withLabel(user) });
}

// POST /api/users/:id/reset-password
export async function resetPassword(req, res) {
  const user = await User.findById(req.params.id).select('+passwordHash');
  if (!user) throw ApiError.notFound('User not found');
  await user.setPassword(req.body.newPassword);
  user.mustChangePassword = String(user._id) !== String(req.user._id);
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.updatedBy = req.user._id;
  await user.save();
  await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokeReason: 'password_change' } });
  await logActivity({
    req, action: 'PASSWORD_RESET', module: 'Users', description: `Reset the password of @${user.username}`,
    targetId: user._id, targetModel: 'User',
  });
  res.json({ success: true, message: 'Password reset. The user must change it at next sign-in.' });
}

// POST /api/users/:id/unlock
export async function unlockUser(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  const wasLocked = user.isLocked;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.updatedBy = req.user._id;
  await user.save();
  await logActivity({
    req, action: 'USER_UNLOCKED', module: 'Users', description: `Unlocked account @${user.username}${wasLocked ? '' : ' (was not locked)'}`,
    targetId: user._id, targetModel: 'User',
  });
  res.json({ success: true, message: 'Account unlocked', data: withLabel(user) });
}
