import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request, app, setupDatabase, teardown, loginAs, PASSWORDS, isoDays } from './helpers.js';

describe('Role-based access control (enforced on the server)', () => {
  let fx; let admin; let staff; let viewer;
  before(async () => {
    fx = await setupDatabase();
    admin = await loginAs('admin', PASSWORDS.admin);
    staff = await loginAs('staff', PASSWORDS.staff);
    viewer = await loginAs('viewer', PASSWORDS.viewer);
  });
  after(teardown);

  const newMed = { name: 'Cetirizine', genericName: 'Cetirizine', category: 'Antihistamine', dosageForm: 'Tablet', strength: '10 mg', prescriptionClass: 'OTC', baseUnit: 'tablet', minimumStockLevel: 10 };

  it('requires authentication for protected routes', async () => {
    for (const path of ['/api/dashboard', '/api/medicines', '/api/activity', '/api/audit-logs', '/api/reports/inventory']) {
      assert.equal((await request(app).get(path)).status, 401, path);
    }
  });

  it('all roles can read inventory', async () => {
    for (const a of [admin, staff, viewer]) assert.equal((await a.agent.get('/api/medicines')).status, 200);
  });

  it('only admins can create, edit or archive medicines', async () => {
    assert.equal((await viewer.agent.post('/api/medicines').send(newMed)).status, 403);
    assert.equal((await staff.agent.post('/api/medicines').send(newMed)).status, 403);
    assert.equal((await staff.agent.put(`/api/medicines/${fx.medicine._id}`).send({ minimumStockLevel: 1 })).status, 403);
    assert.equal((await staff.agent.patch(`/api/medicines/${fx.medicine._id}/archive`)).status, 403);
    assert.equal((await admin.agent.post('/api/medicines').send(newMed)).status, 201);
  });

  it('there is no route that permanently deletes medicines', async () => {
    const res = await admin.agent.delete(`/api/medicines/${fx.medicine._id}`);
    assert.equal(res.status, 404);
  });

  it('viewers cannot perform stock-in, stock-out, adjustments or POS checkout', async () => {
    const stockIn = { medicineId: String(fx.medicine._id), supplierId: String(fx.supplier._id), lotNumber: 'V1', expirationDate: isoDays(300), quantity: 1, unit: 'box' };
    assert.equal((await viewer.agent.post('/api/stock/in').send(stockIn)).status, 403);
    assert.equal((await viewer.agent.post('/api/stock/out').send({ medicineId: String(fx.medicine._id), quantity: 1, unit: 'tablet' })).status, 403);
    assert.equal((await viewer.agent.post('/api/adjustments').send({})).status, 403);
    assert.equal((await viewer.agent.post('/api/pos/checkout').send({})).status, 403);
    assert.equal((await staff.agent.post('/api/stock/in').send(stockIn)).status, 201);
  });

  it('only admins manage users, suppliers and settings', async () => {
    assert.equal((await staff.agent.get('/api/users')).status, 403);
    assert.equal((await viewer.agent.get('/api/users')).status, 403);
    assert.equal((await staff.agent.post('/api/suppliers').send({ name: 'X' })).status, 403);
    assert.equal((await staff.agent.put('/api/settings').send({ slowMovingDays: 30 })).status, 403);
    assert.equal((await admin.agent.get('/api/users')).status, 200);
  });

  it('staff cannot give themselves admin rights', async () => {
    const res = await staff.agent.put(`/api/users/${fx.users.staff._id}`).send({ role: 'admin' });
    assert.equal(res.status, 403);
  });

  it('staff see only their own activity; admins see everyone', async () => {
    const mine = await staff.agent.get('/api/activity?limit=100');
    assert.equal(mine.status, 200);
    assert.ok(mine.body.data.length > 0);
    assert.ok(mine.body.data.every((a) => String(a.user) === String(fx.users.staff._id)));
    const others = await staff.agent.get(`/api/activity/user/${fx.users.admin._id}`);
    assert.equal(others.status, 403);
    const all = await admin.agent.get('/api/activity?limit=100');
    assert.ok(new Set(all.body.data.map((a) => String(a.user))).size > 1);
  });

  it('audit logs are visible to admins and auditors, not to staff', async () => {
    assert.equal((await admin.agent.get('/api/audit-logs')).status, 200);
    assert.equal((await viewer.agent.get('/api/audit-logs')).status, 200);
    assert.equal((await staff.agent.get('/api/audit-logs')).status, 403);
  });

  it('logs cannot be modified or deleted through the API', async () => {
    const list = await admin.agent.get('/api/activity');
    const id = list.body.data[0]._id;
    assert.equal((await admin.agent.put(`/api/activity/${id}`).send({ description: 'x' })).status, 404);
    assert.equal((await admin.agent.delete(`/api/activity/${id}`)).status, 404);
    assert.equal((await admin.agent.delete('/api/audit-logs')).status, 404);
  });

  it('restricts oversight reports to admins and auditors', async () => {
    assert.equal((await staff.agent.get('/api/reports/audit')).status, 403);
    assert.equal((await viewer.agent.get('/api/reports/audit')).status, 200);
    assert.equal((await staff.agent.get('/api/reports/inventory')).status, 200);
  });
});
