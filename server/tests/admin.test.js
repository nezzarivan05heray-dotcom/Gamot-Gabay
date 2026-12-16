import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { models, setupDatabase, teardown, loginAs, PASSWORDS, isoDays } from './helpers.js';

describe('Users, dashboard, alerts, reports and settings', () => {
  let fx; let admin; let staff; let viewer;
  before(async () => {
    fx = await setupDatabase();
    admin = await loginAs('admin', PASSWORDS.admin);
    staff = await loginAs('staff', PASSWORDS.staff);
    viewer = await loginAs('viewer', PASSWORDS.viewer);
    const base = { medicineId: String(fx.medicine._id), supplierId: String(fx.supplier._id), unit: 'strip' };
    await staff.agent.post('/api/stock/in').send({ ...base, lotNumber: 'SOON', expirationDate: isoDays(20), quantity: 3 });
    await staff.agent.post('/api/stock/in').send({ ...base, lotNumber: 'LATER', expirationDate: isoDays(500), quantity: 1 });
  });
  after(teardown);

  describe('User management (admin-controlled registration)', () => {
    const newUser = { fullName: 'Liza Soberano', email: 'liza@test.local', username: 'liza', password: 'Strong@Pass2026', confirmPassword: 'Strong@Pass2026', role: 'viewer' };
    let id;

    it('validates registration fields: weak password, mismatch, email, role', async () => {
      const cases = [
        { ...newUser, password: 'weakpass', confirmPassword: 'weakpass' },
        { ...newUser, confirmPassword: 'Different@2026' },
        { ...newUser, email: 'not-an-email' },
        { ...newUser, role: 'superuser' },
        { ...newUser, username: 'a b' },
      ];
      for (const c of cases) assert.equal((await admin.agent.post('/api/users').send(c)).status, 400);
    });

    it('creates the account, records the creating admin and prevents duplicates', async () => {
      const res = await admin.agent.post('/api/users').send(newUser);
      assert.equal(res.status, 201);
      id = res.body.data._id;
      const u = await models.User.findById(id).lean();
      assert.equal(String(u.createdBy), String(fx.users.admin._id));
      assert.ok(u.createdAt);
      assert.equal((await admin.agent.post('/api/users').send({ ...newUser, username: 'other' })).status, 409);
      assert.equal((await admin.agent.post('/api/users').send({ ...newUser, email: 'other@test.local' })).status, 409);
      assert.ok(await models.UserActivityLog.exists({ action: 'USER_CREATED', targetId: id }));
    });

    it('edits user info, changes role (with log) and resets password', async () => {
      const res = await admin.agent.put(`/api/users/${id}`).send({ fullName: 'Liza S.', role: 'staff' });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.role, 'staff');
      assert.ok(await models.UserActivityLog.exists({ action: 'ROLE_CHANGED', targetId: id }));
      const reset = await admin.agent.post(`/api/users/${id}/reset-password`).send({ newPassword: 'Reset@Pass2026', confirmPassword: 'Reset@Pass2026' });
      assert.equal(reset.status, 200);
    });

    it('protects against self-demotion, self-deactivation and losing the last admin', async () => {
      assert.equal((await admin.agent.put(`/api/users/${fx.users.admin._id}`).send({ role: 'viewer' })).status, 403);
      assert.equal((await admin.agent.patch(`/api/users/${fx.users.admin._id}/status`).send({ isActive: false })).status, 403);
      await admin.agent.patch(`/api/users/${fx.users.admin2._id}/status`).send({ isActive: false });
      const admin2 = await models.User.findById(fx.users.admin2._id);
      assert.equal(admin2.isActive, false);
      await admin.agent.patch(`/api/users/${fx.users.admin2._id}/status`).send({ isActive: true });
    });

    it('shows an individual user activity history', async () => {
      const res = await admin.agent.get(`/api/activity/user/${fx.users.staff._id}`);
      assert.equal(res.status, 200);
      assert.ok(res.body.data.some((a) => a.action === 'STOCK_IN'));
      assert.ok(res.body.data.every((a) => String(a.user) === String(fx.users.staff._id)));
    });
  });

  describe('Dashboard', () => {
    it('computes every figure from the database', async () => {
      const res = await viewer.agent.get('/api/dashboard');
      assert.equal(res.status, 200);
      const s = res.body.data.summary;
      assert.equal(s.totalMedicines, await models.Medicine.countDocuments({ is_archived: false }));
      assert.equal(s.totalAvailableStock, 40);
      assert.equal(s.lowStock, 1, 'Paracetamol 40 <= minimum 50');
      assert.equal(s.nearExpiryBatches, 1);
      assert.equal(s.totalSuppliers, 1);
      assert.equal(s.totalTransactions, await models.StockTransaction.countDocuments());
      assert.equal(res.body.data.movement.length, 30);
      assert.equal(res.body.data.movement.at(-1).stockIn, 40);
    });
  });

  describe('Alerts & notification centre', () => {
    it('raises low-stock and tiered near-expiry alerts, with per-user read status', async () => {
      const res = await staff.agent.get('/api/notifications');
      const types = res.body.data.map((n) => n.type);
      assert.ok(types.includes('LOW_STOCK'));
      assert.ok(types.includes('NEAR_EXPIRY'));
      const near = res.body.data.find((n) => n.type === 'NEAR_EXPIRY');
      assert.match(near.title, /30 days/);
      assert.equal(near.isRead, false);
      await staff.agent.patch(`/api/notifications/${near._id}/read`);
      const again = await staff.agent.get('/api/notifications');
      assert.equal(again.body.data.find((n) => n._id === near._id).isRead, true);
      const forAdmin = await admin.agent.get('/api/notifications');
      assert.equal(forAdmin.body.data.find((n) => n._id === near._id).isRead, false, 'read status is per user');
    });

    it('resolves alerts automatically when the condition clears', async () => {
      await staff.agent.post('/api/stock/in').send({ medicineId: String(fx.medicine._id), supplierId: String(fx.supplier._id), unit: 'box', lotNumber: 'BULK', expirationDate: isoDays(600), quantity: 2 });
      const open = await models.Notification.countDocuments({ type: 'LOW_STOCK', isResolved: false });
      assert.equal(open, 0);
    });
  });

  describe('Reports', () => {
    const keys = ['inventory', 'stock-in', 'stock-out', 'low-stock', 'out-of-stock', 'near-expiry', 'expired', 'slow-moving', 'adjustments', 'suppliers', 'user-activity', 'audit'];
    it('provides all 12 reports to administrators', async () => {
      const list = await admin.agent.get('/api/reports');
      assert.deepEqual(list.body.data.map((r) => r.key).sort(), [...keys].sort());
      for (const k of keys) {
        const res = await admin.agent.get(`/api/reports/${k}`);
        assert.equal(res.status, 200, k);
        assert.ok(Array.isArray(res.body.data.rows));
      }
    });

    it('filters by date range and exports CSV', async () => {
      const r = await admin.agent.get(`/api/reports/stock-in?from=${isoDays(-1)}&to=${isoDays(0)}`);
      assert.equal(r.body.data.count, 3);
      const none = await admin.agent.get(`/api/reports/stock-in?from=${isoDays(-30)}&to=${isoDays(-10)}`);
      assert.equal(none.body.data.count, 0);
      const csv = await admin.agent.get('/api/reports/inventory?format=csv');
      assert.match(csv.headers['content-type'], /text\/csv/);
      assert.match(csv.headers['content-disposition'], /attachment; filename="gamot-gabay_inventory_/);
      assert.match(csv.text, /Code,Medicine,Generic Name/);
    });
  });

  describe('Settings', () => {
    it('validates and saves thresholds, and logs the change', async () => {
      assert.equal((await admin.agent.put('/api/settings').send({ expiryAlertThresholds: [-5] })).status, 400);
      assert.equal((await admin.agent.put('/api/settings').send({ sessionTimeoutMinutes: 2 })).status, 400);
      const res = await admin.agent.put('/api/settings').send({ expiryAlertThresholds: [30, 120, 60], defaultRotationMethod: 'FIFO' });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.data.expiryAlertThresholds, [120, 60, 30]);
      assert.ok(await models.UserActivityLog.exists({ action: 'SETTINGS_UPDATED' }));
      const rec = await staff.agent.get(`/api/medicines/${fx.medicine._id}/recommendation`);
      assert.equal(rec.body.data.method, 'FIFO');
    });
  });
});
