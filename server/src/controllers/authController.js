import { User, Session } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logActivity } from '../services/activityService.js';
import { getSettings } from '../services/settingsService.js';
import { notifyAdmins } from '../services/notificationService.js';
import { signToken, newSessionId, COOKIE_NAME, cookieOptions } from '../middleware/auth.js';
import { getClientIp } from '../utils/helpers.js';
import { ROLE_LABELS } from '../config/constants.js';

const GENERIC_FAIL = 'Invalid email/username or password';

function publicUser(user) {
  const u = user.toJSON();
  return { ...u, roleLabel: ROLE_LABELS[u.role] };
}

// POST /api/auth/login
export async function login(req, res) {
  const { identifier, password } = req.body;
  const settings = await getSettings();
  const id = identifier.toLowerCase();
  const user = await User.findOne({ $or: [{ email: id }, { username: id }] }).select('+passwordHash');

  if (!user) {
    await logActivity({
      req, userName: identifier, userRole: 'unknown', action: 'LOGIN_FAILED', module: 'Authentication',
      description: `Failed login for unknown account "${identifier}"`, status: 'failure',
    });
    throw ApiError.unauthorized(GENERIC_FAIL);
  }

  const actor = { user, req, module: 'Authentication', targetId: user._id, targetModel: 'User' };

  if (!user.isActive) {
    await logActivity({ ...actor, action: 'LOGIN_FAILED', description: 'Login attempt on a deactivated account', status: 'failure' });
    throw ApiError.forbidden('This account has been deactivated. Please contact your administrator.');
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    const mins = Math.ceil((user.lockUntil - Date.now()) / 60000);
    await logActivity({ ...actor, action: 'LOGIN_BLOCKED', description: 'Login attempt while account is locked', status: 'failure' });
    throw new ApiError(423, `Account locked after too many failed attempts. Try again in ${mins} minute(s) or ask an administrator to unlock it.`);
  }

  // Lock period expired: start counting again.
  if (user.lockUntil && user.lockUntil <= new Date()) {
    await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0, lockUntil: null } });
    user.failedLoginAttempts = 0;
  }

  const ok = await user.comparePassword(password);
  if (!ok) {
    const updated = await User.findOneAndUpdate({ _id: user._id }, { $inc: { failedLoginAttempts: 1 } }, { returnDocument: 'after' });
    const attempts = updated.failedLoginAttempts;
    if (attempts >= settings.maxFailedLogins) {
      const lockUntil = new Date(Date.now() + settings.lockoutMinutes * 60000);
      await User.updateOne({ _id: user._id }, { $set: { lockUntil } });
      await logActivity({
        ...actor, action: 'ACCOUNT_LOCKED', status: 'failure',
        description: `Account locked for ${settings.lockoutMinutes} minutes after ${attempts} consecutive failed logins`,
      });
      await notifyAdmins('Account locked', `${user.fullName} (@${user.username}) was locked after ${attempts} failed login attempts.`, '/users');
      throw new ApiError(423, `Too many failed attempts. Your account is locked for ${settings.lockoutMinutes} minutes.`);
    }
    await logActivity({ ...actor, action: 'LOGIN_FAILED', status: 'failure', description: `Incorrect password (attempt ${attempts} of ${settings.maxFailedLogins})` });
    const left = settings.maxFailedLogins - attempts;
    throw new ApiError(401, `${GENERIC_FAIL}. ${left} attempt(s) remaining before the account is locked.`);
  }

  await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0, lockUntil: null, lastLoginAt: new Date() } });

  const sid = newSessionId();
  await Session.create({
    sid, user: user._id, ipAddress: getClientIp(req), userAgent: req.headers['user-agent']?.slice(0, 250),
    lastActivityAt: new Date(), expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
  });
  const token = signToken(user, sid);
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: 24 * 3600 * 1000 });

  await logActivity({ ...actor, action: 'LOGIN_SUCCESS', description: 'Signed in successfully' });

  res.json({
    success: true,
    message: `Welcome back, ${user.fullName.split(' ')[0]}!`,
    data: { user: publicUser(user), token, sessionTimeoutMinutes: settings.sessionTimeoutMinutes },
  });
}

// POST /api/auth/logout
export async function logout(req, res) {
  const reason = req.body?.reason === 'timeout' ? 'timeout' : 'logout';
  await Session.updateOne({ _id: req.session._id }, { $set: { revokedAt: new Date(), revokeReason: reason } });
  await logActivity({
    req, action: reason === 'timeout' ? 'SESSION_TIMEOUT' : 'LOGOUT', module: 'Authentication',
    description: reason === 'timeout' ? 'Signed out automatically due to inactivity' : 'Signed out',
    targetId: req.user._id, targetModel: 'User',
  });
  res.clearCookie(COOKIE_NAME, cookieOptions());
  res.json({ success: true, message: 'Signed out' });
}

// GET /api/auth/me
export async function me(req, res) {
  const settings = await getSettings();
  res.json({ success: true, data: { user: publicUser(req.user), sessionTimeoutMinutes: settings.sessionTimeoutMinutes } });
}

// POST /api/auth/ping  - keeps the server session alive while the user is active in the UI
export async function ping(req, res) {
  await Session.updateOne({ _id: req.session._id }, { $set: { lastActivityAt: new Date() } });
  res.json({ success: true, data: { at: new Date() } });
}

// PUT /api/auth/password
export async function changePassword(req, res) {
  const user = await User.findById(req.user._id).select('+passwordHash');
  const ok = await user.comparePassword(req.body.currentPassword);
  if (!ok) {
    await logActivity({ req, action: 'PASSWORD_CHANGE_FAILED', module: 'Authentication', description: 'Password change failed: wrong current password', status: 'failure', targetId: user._id, targetModel: 'User' });
    throw ApiError.badRequest('Current password is incorrect', [{ field: 'currentPassword', message: 'Current password is incorrect' }]);
  }
  await user.setPassword(req.body.newPassword);
  user.mustChangePassword = false;
  await user.save();
  // Revoke every other session; keep the current one alive by re-issuing it.
  await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokeReason: 'password_change' } });
  const sid = newSessionId();
  await Session.create({ sid, user: user._id, ipAddress: getClientIp(req), userAgent: req.headers['user-agent']?.slice(0, 250), expiresAt: new Date(Date.now() + 24 * 3600 * 1000) });
  res.cookie(COOKIE_NAME, signToken(user, sid), { ...cookieOptions(), maxAge: 24 * 3600 * 1000 });
  await logActivity({ req, user, action: 'PASSWORD_CHANGED', module: 'Authentication', description: 'Changed own password', targetId: user._id, targetModel: 'User' });
  res.json({ success: true, message: 'Password updated. Other sessions were signed out.' });
}

// PUT /api/auth/profile
export async function updateProfile(req, res) {
  const before = req.user.fullName;
  req.user.fullName = req.body.fullName;
  req.user.updatedBy = req.user._id;
  await req.user.save();
  await logActivity({
    req, action: 'PROFILE_UPDATED', module: 'Users', description: 'Updated own profile',
    targetId: req.user._id, targetModel: 'User', previousValues: { fullName: before }, newValues: { fullName: req.user.fullName },
  });
  res.json({ success: true, message: 'Profile updated', data: publicUser(req.user) });
}
