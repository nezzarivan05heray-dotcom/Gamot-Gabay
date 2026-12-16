import { Setting } from '../models/index.js';
import { env } from '../config/env.js';

let cache = null;
let cacheAt = 0;
const TTL = 30_000;

export async function getSettings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cacheAt < TTL) return cache;
  let doc = await Setting.findById('system').lean();
  if (!doc) {
    doc = (await Setting.create({ _id: 'system', sessionTimeoutMinutes: env.sessionTimeoutMinutes })).toObject();
  }
  doc.expiryAlertThresholds = [...doc.expiryAlertThresholds].sort((a, b) => b - a);
  cache = doc;
  cacheAt = Date.now();
  return doc;
}

export function invalidateSettingsCache() {
  cache = null;
}

/** Largest threshold = window for "near expiry". */
export async function nearExpiryWindowDays() {
  const s = await getSettings();
  return Math.max(...s.expiryAlertThresholds);
}
