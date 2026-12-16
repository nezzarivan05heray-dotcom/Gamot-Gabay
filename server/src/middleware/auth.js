import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { User, Session } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { getSettings } from '../services/settingsService.js';

export const COOKIE_NAME = 'gg_token';
const TOUCH_INTERVAL_MS = 15_000;

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'strict',
    path: '/',
  };
}

export function signToken(user, sid) {
  return jwt.sign({ sub: String(user._id), role: user.role, sid }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn, algorithm: 'HS256', issuer: 'gamot-gabay',
  });
}

export const newSessionId = () => crypto.randomBytes(24).toString('hex');

function extractToken(req) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  return req.cookies?.[COOKIE_NAME] || null;
}

/** Verifies the JWT, the server-side session (revocation + inactivity timeout) and the account state. */
export async function authenticate(req, _res, next) {
  const token = extractToken(req);
  if (!token) throw ApiError.unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'], issuer: 'gamot-gabay' });
  } catch {
    throw ApiError.unauthorized('Your session is invalid or has expired. Please sign in again.');
  }

  const session = await Session.findOne({ sid: String(payload.sid) });
  if (!session || session.revokedAt) throw ApiError.unauthorized('Your session has ended. Please sign in again.');

  const settings = await getSettings();
  const timeoutMs = settings.sessionTimeoutMinutes * 60_000;
  const now = Date.now();
  if (now - session.lastActivityAt.getTime() > timeoutMs) {
    session.revokedAt = new Date();
    session.revokeReason = 'timeout';
    await session.save();
    const err = ApiError.unauthorized('You were signed out after a period of inactivity.');
    err.code = 'SESSION_TIMEOUT';
    throw err;
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) throw ApiError.unauthorized('This account is inactive. Contact your administrator.');
  if (user.passwordChangedAt && session.createdAt < user.passwordChangedAt) {
    throw ApiError.unauthorized('Your password was changed. Please sign in again.');
  }

  if (now - session.lastActivityAt.getTime() > TOUCH_INTERVAL_MS) {
    await Session.updateOne({ _id: session._id }, { $set: { lastActivityAt: new Date() } });
  }

  req.user = user;
  req.session = session;
  next();
}

/** Role-based authorization. Enforced on every protected route on the server. */
export const authorize = (...roles) => (req, _res, next) => {
  if (!req.user) throw ApiError.unauthorized();
  if (!roles.includes(req.user.role)) throw ApiError.forbidden();
  next();
};

/** Authenticates external systems (POS/EHR) with a shared API key using constant-time comparison. */
export function integrationAuth(req, _res, next) {
  const provided = String(req.headers['x-integration-key'] || '');
  const expected = env.posApiKey;
  if (!expected) throw ApiError.forbidden('Integration API is not configured');
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  if (!provided || !crypto.timingSafeEqual(a, b)) throw ApiError.unauthorized('Invalid integration key');
  next();
}
