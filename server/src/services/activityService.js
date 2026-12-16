import crypto from 'node:crypto';
import { UserActivityLog } from '../models/index.js';
import { getClientIp } from '../utils/helpers.js';

const SENSITIVE = /password|hash|token|secret/i;

function scrub(values) {
  if (!values || typeof values !== 'object') return values ?? null;
  const out = Array.isArray(values) ? [] : {};
  for (const [k, v] of Object.entries(values)) {
    if (SENSITIVE.test(k)) continue;
    out[k] = v && typeof v === 'object' && !(v instanceof Date) && !v._bsontype ? scrub(v) : v;
  }
  return out;
}

/**
 * Append a user activity record. Always generated on the server.
 * Logging must never break the main request, so failures are reported but swallowed.
 */
export async function logActivity({
  req, user, userName, userRole, action, module, description,
  targetId = null, targetModel = null, previousValues = null, newValues = null, status = 'success', session = null, timestamp = new Date(),
}) {
  try {
    const actor = user || req?.user;
    const doc = {
      activityCode: `ACT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      user: actor?._id || null,
      userName: userName || actor?.fullName || 'Unknown',
      userRole: userRole || actor?.role || 'unknown',
      action, module, description, targetId, targetModel,
      previousValues: scrub(previousValues),
      newValues: scrub(newValues),
      status,
      ipAddress: req ? getClientIp(req) : 'system',
      userAgent: req?.headers?.['user-agent']?.slice(0, 250) || '',
      timestamp,
    };
    await UserActivityLog.create([doc], { session });
  } catch (err) {
    console.error('[activity-log] failed to record activity:', err.message);
  }
}

/** Builds {previous, next} objects containing only fields that changed. */
export function diff(before, after, fields) {
  const previous = {};
  const next = {};
  for (const f of fields) {
    const a = before?.[f];
    const b = after?.[f];
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      previous[f] = a ?? null;
      next[f] = b ?? null;
    }
  }
  return { previous, next, changed: Object.keys(next) };
}
