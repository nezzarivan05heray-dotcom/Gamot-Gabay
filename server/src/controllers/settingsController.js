import { Setting } from '../models/index.js';
import { getSettings, invalidateSettingsCache } from '../services/settingsService.js';
import { logActivity, diff } from '../services/activityService.js';
import { refreshAlertsSafely, notifyAdmins } from '../services/notificationService.js';

const FIELDS = ['pharmacyName', 'expiryAlertThresholds', 'defaultRotationMethod', 'slowMovingDays', 'sessionTimeoutMinutes', 'maxFailedLogins', 'lockoutMinutes', 'adminAdjustmentsAutoApprove'];

// GET /api/settings
export async function getSettingsCtrl(_req, res) {
  res.json({ success: true, data: await getSettings({ fresh: true }) });
}

// PUT /api/settings
export async function updateSettings(req, res) {
  const before = await getSettings({ fresh: true });
  const update = { ...req.body, updatedBy: req.user._id };
  if (update.expiryAlertThresholds) update.expiryAlertThresholds = [...new Set(update.expiryAlertThresholds)].sort((a, b) => b - a);
  await Setting.findByIdAndUpdate('system', { $set: update }, { runValidators: true, upsert: true });
  invalidateSettingsCache();
  const after = await getSettings({ fresh: true });
  const { previous, next, changed } = diff(before, after, FIELDS);
  if (changed.length) {
    await logActivity({ req, action: 'SETTINGS_UPDATED', module: 'Settings', description: `Updated system settings: ${changed.join(', ')}`, previousValues: previous, newValues: next });
    await notifyAdmins('System settings changed', `${req.user.fullName} updated: ${changed.join(', ')}.`, '/settings');
    await refreshAlertsSafely();
  }
  res.json({ success: true, message: changed.length ? 'Settings saved' : 'No changes detected', data: after });
}
