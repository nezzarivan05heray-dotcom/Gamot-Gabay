import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app, request, models, setupDatabase, teardown, loginAs, PASSWORDS, isoDays } from './helpers.js';

const DAY = 86400000;

describe('Inventory: CRUD, units, batches, FEFO/FIFO, adjustments, POS', () => {
  let fx; let admin; let staff; let medId; let supId;

  before(async () => {
    fx = await setupDatabase();
    admin = await loginAs('admin', PASSWORDS.admin);
    staff = await loginAs('staff', PASSWORDS.staff);
    medId = String(fx.medicine._id);
    supId = String(fx.supplier._id);
  });
  after(teardown);

  const stockIn = (agent, body) => agent.post('/api/stock/in').send({ medicineId: medId, supplierId: supId, unit: 'box', ...body });
  const batchQty = async (lot) => (await models.Batch.findOne({ lotNumber: lot }).lean()).remainingQuantity;

  describe('Medicine CRUD', () => {
    let createdId;
    const body = {
      name: 'Amoxicillin', genericName: 'Amoxicillin Trihydrate', brandName: 'Amoxi', category: 'Antibiotic', dosageForm: 'Capsule',
      strength: '500 mg', manufacturer: 'Test Labs', barcode: '4800000000011', prescriptionClass: 'Rx', baseUnit: 'capsule',
      unitConversions: [{ unit: 'strip', factor: 10 }, { unit: 'box', factor: 100 }], minimumStockLevel: 100, unitPrice: 6.5,
    };

    it('creates a medicine with an auto-generated code and conversion table', async () => {
      const res = await admin.agent.post('/api/medicines').send(body);
      assert.equal(res.status, 201);
      assert.match(res.body.data.medicineCode, /^MED-\d{4}$/);
      assert.deepEqual(res.body.data.unitConversions.map((c) => [c.unit, c.factor]), [['capsule', 1], ['strip', 10], ['box', 100]]);
      createdId = res.body.data._id;
      assert.ok(await models.AuditLog.exists({ action: 'ADD', medicine: createdId }));
      assert.ok(await models.UserActivityLog.exists({ action: 'MEDICINE_CREATED', targetId: createdId }));
    });

    it('rejects duplicates, invalid data and invalid unit conversions', async () => {
      assert.equal((await admin.agent.post('/api/medicines').send(body)).status, 409);
      assert.equal((await admin.agent.post('/api/medicines').send({ ...body, name: 'X', barcode: undefined, minimumStockLevel: -5 })).status, 400);
      assert.equal((await admin.agent.post('/api/medicines').send({ ...body, name: 'Y', barcode: undefined, unitConversions: [{ unit: 'box', factor: 0 }] })).status, 400);
      assert.equal((await admin.agent.post('/api/medicines').send({ ...body, name: 'Z', barcode: undefined, unitConversions: [{ unit: 'box', factor: 2.5 }] })).status, 400);
      assert.equal((await admin.agent.post('/api/medicines').send({ ...body, name: 'W', barcode: undefined, unitConversions: [{ unit: 'capsule', factor: 10 }] })).status, 400);
      assert.equal((await admin.agent.post('/api/medicines').send({ ...body, name: 'V', barcode: undefined, category: 'Magic' })).status, 400);
    });

    it('reads, searches, filters and sorts medicines with live stock figures', async () => {
      const one = await admin.agent.get(`/api/medicines/${createdId}`);
      assert.equal(one.status, 200);
      assert.equal(one.body.data.availableQuantity, 0);
      assert.equal(one.body.data.stockStatus, 'out_of_stock');
      const search = await admin.agent.get('/api/medicines?search=amoxi');
      assert.equal(search.body.data.length, 1);
      const filter = await admin.agent.get('/api/medicines?category=Antibiotic');
      assert.ok(filter.body.data.every((m) => m.category === 'Antibiotic'));
      const sorted = await admin.agent.get('/api/medicines?sort=-name');
      assert.equal(sorted.body.data[0].name, 'Paracetamol');
      assert.equal((await admin.agent.get('/api/medicines/123')).status, 404);
    });

    it('updates a medicine and records previous / new values', async () => {
      const res = await admin.agent.put(`/api/medicines/${createdId}`).send({ minimumStockLevel: 120, description: 'Updated' });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.minimumStockLevel, 120);
      assert.equal(res.body.data.brandName, 'Amoxi', 'fields not sent must not be cleared');
      const log = await models.UserActivityLog.findOne({ action: 'MEDICINE_UPDATED', targetId: createdId }).lean();
      assert.equal(log.previousValues.minimumStockLevel, 100);
      assert.equal(log.newValues.minimumStockLevel, 120);
    });

    it('archives (soft-deletes) instead of deleting, and can restore', async () => {
      const res = await admin.agent.patch(`/api/medicines/${createdId}/archive`).send({ reason: 'Discontinued' });
      assert.equal(res.status, 200);
      const doc = await models.Medicine.findById(createdId).lean();
      assert.equal(doc.is_archived, true, 'record still exists in the database');
      const list = await admin.agent.get('/api/medicines?search=amoxi');
      assert.equal(list.body.data.length, 0);
      const archived = await admin.agent.get('/api/medicines?archived=true');
      assert.equal(archived.body.data.length, 1);
      assert.equal((await admin.agent.put(`/api/medicines/${createdId}`).send({ minimumStockLevel: 1 })).status, 400);
      assert.equal((await admin.agent.patch(`/api/medicines/${createdId}/restore`)).status, 200);
    });
  });

  describe('Stock-In with unit conversion', () => {
    it('converts 5 boxes x 100 tablets into 500 base units and creates batch, transaction and audit', async () => {
      const res = await stockIn(staff.agent, { lotNumber: 'LATE-EXP', expirationDate: isoDays(400), dateReceived: isoDays(-30), quantity: 5, purchaseCost: 900 });
      assert.equal(res.status, 201, res.body.message);
      assert.equal(res.body.data.baseQuantity, 500);
      assert.equal(await batchQty('LATE-EXP'), 500);
      const txn = await models.StockTransaction.findOne({ referenceNo: res.body.data.referenceNo }).lean();
      assert.equal(txn.type, 'STOCK_IN');
      assert.equal(txn.unitQuantity, 5);
      assert.equal(txn.conversionFactor, 100);
      assert.equal(txn.newQuantity, 500);
      assert.equal(txn.unitCost, 1.8);
      const audit = await models.AuditLog.findOne({ action: 'STOCK_IN', referenceNo: res.body.data.referenceNo }).lean();
      assert.equal(audit.quantityChanged, 500);
      assert.equal(audit.previousQuantity, 0);
    });

    it('adds a second batch that expires sooner but was received later', async () => {
      const res = await stockIn(staff.agent, { lotNumber: 'EARLY-EXP', expirationDate: isoDays(120), quantity: 2, unit: 'strip' });
      assert.equal(res.status, 201);
      assert.equal(await batchQty('EARLY-EXP'), 20);
    });

    it('rejects invalid stock-in input', async () => {
      const cases = [
        { lotNumber: 'X1', expirationDate: isoDays(100), quantity: -1 },
        { lotNumber: 'X2', expirationDate: isoDays(100), quantity: 0 },
        { lotNumber: 'X3', expirationDate: isoDays(100), quantity: 1.5 },
        { lotNumber: 'X4', expirationDate: 'not-a-date', quantity: 1 },
        { lotNumber: 'X5', expirationDate: isoDays(-5), quantity: 1 },
        { lotNumber: 'X6', expirationDate: isoDays(100), quantity: 1, unit: 'vial' },
        { lotNumber: 'X7', expirationDate: isoDays(100), manufacturingDate: isoDays(200), quantity: 1 },
        { lotNumber: 'X8', expirationDate: isoDays(100), quantity: 1, purchaseCost: -10 },
      ];
      for (const c of cases) {
        const res = await stockIn(staff.agent, c);
        assert.equal(res.status, 400, `${c.lotNumber}: ${res.body.message}`);
      }
      assert.equal(await models.Batch.countDocuments({ lotNumber: /^X\d$/ }), 0);
    });

    it('rejects re-using a lot number with a different expiry', async () => {
      const res = await stockIn(staff.agent, { lotNumber: 'LATE-EXP', expirationDate: isoDays(200), quantity: 1 });
      assert.equal(res.status, 409);
    });
  });

  describe('FEFO / FIFO rotation and Stock-Out rules', () => {
    before(async () => {
      // Expired batch that is still on hand (inserted directly to simulate passage of time).
      await models.Batch.create({
        batchCode: 'BAT-EXPIRED', medicine: fx.medicine._id, lotNumber: 'EXPIRED-LOT', expirationDate: new Date(Date.now() - 3 * DAY),
        quantityReceived: 50, remainingQuantity: 50, dateReceived: new Date(Date.now() - 300 * DAY), supplier: fx.supplier._id,
      });
    });

    it('recommends the nearest-expiry batch for FEFO and the earliest-received for FIFO, never an expired one', async () => {
      const fefo = await staff.agent.get(`/api/medicines/${medId}/recommendation?method=FEFO`);
      assert.equal(fefo.body.data.recommended.lotNumber, 'EARLY-EXP');
      assert.equal(fefo.body.data.expiredBatchesBlocked, 1);
      const fifo = await staff.agent.get(`/api/medicines/${medId}/recommendation?method=FIFO`);
      assert.equal(fifo.body.data.recommended.lotNumber, 'LATE-EXP');
      assert.equal(fifo.body.data.availableQuantity, 520, 'expired stock is excluded from available quantity');
    });

    it('FEFO stock-out takes from the earliest-expiring batch first and spills over to the next', async () => {
      const res = await staff.agent.post('/api/stock/out').send({ medicineId: medId, quantity: 3, unit: 'strip', method: 'FEFO', recipient: 'Walk-in' });
      assert.equal(res.status, 201, res.body.message);
      assert.deepEqual(res.body.data.lines.map((l) => [l.lotNumber, l.quantity]), [['EARLY-EXP', 20], ['LATE-EXP', 10]]);
      assert.equal(await batchQty('EARLY-EXP'), 0);
      assert.equal((await models.Batch.findOne({ lotNumber: 'EARLY-EXP' })).status, 'depleted');
      assert.equal(await batchQty('LATE-EXP'), 490);
      assert.equal(await batchQty('EXPIRED-LOT'), 50, 'expired batch untouched');
      assert.equal(await models.StockTransaction.countDocuments({ referenceNo: res.body.data.referenceNo }), 2);
      assert.equal(await models.AuditLog.countDocuments({ action: 'STOCK_OUT', referenceNo: res.body.data.referenceNo }), 2);
      assert.ok(await models.UserActivityLog.exists({ action: 'STOCK_OUT', user: fx.users.staff._id }));
    });

    it('FIFO stock-out takes from the earliest-received batch', async () => {
      await stockIn(staff.agent, { lotNumber: 'NEWEST', expirationDate: isoDays(90), quantity: 1 });
      const res = await staff.agent.post('/api/stock/out').send({ medicineId: medId, quantity: 5, unit: 'tablet', method: 'FIFO' });
      assert.equal(res.body.data.lines[0].lotNumber, 'LATE-EXP');
    });

    it('blocks dispensing an expired batch, even when selected manually', async () => {
      const expired = await models.Batch.findOne({ lotNumber: 'EXPIRED-LOT' });
      const res = await staff.agent.post('/api/stock/out').send({ medicineId: medId, quantity: 1, unit: 'tablet', batchId: String(expired._id) });
      assert.equal(res.status, 400);
      assert.match(res.body.message, /expired/i);
    });

    it('blocks dispensing more than the available quantity and never goes negative', async () => {
      const before = await models.Batch.find({ medicine: fx.medicine._id }).lean();
      const res = await staff.agent.post('/api/stock/out').send({ medicineId: medId, quantity: 100, unit: 'box' });
      assert.equal(res.status, 400);
      assert.match(res.body.message, /Insufficient stock/);
      const after = await models.Batch.find({ medicine: fx.medicine._id }).lean();
      assert.deepEqual(after.map((b) => b.remainingQuantity), before.map((b) => b.remainingQuantity));
      assert.ok(after.every((b) => b.remainingQuantity >= 0));
    });

    it('handles concurrent stock-outs without overselling', async () => {
      await stockIn(staff.agent, { lotNumber: 'RACE', expirationDate: isoDays(60), quantity: 1, unit: 'strip' }); // 10 tablets, earliest expiry
      const race = await models.Batch.findOne({ lotNumber: 'RACE' });
      const attempts = await Promise.all(Array.from({ length: 6 }, () =>
        request(app).post('/api/stock/out').set('Authorization', `Bearer ${staff.token}`).send({ medicineId: medId, quantity: 4, unit: 'tablet', batchId: String(race._id) })));
      const ok = attempts.filter((r) => r.status === 201).length;
      assert.equal(ok, 2, '10 tablets allow only two orders of 4');
      assert.equal(await batchQty('RACE'), 2);
    });
  });

  describe('Inventory adjustments & disposal', () => {
    let pendingId;
    it('requires a reason and an explanation for "Other"', async () => {
      const batch = await models.Batch.findOne({ lotNumber: 'LATE-EXP' });
      const noReason = await staff.agent.post('/api/adjustments').send({ batchId: String(batch._id), direction: 'decrease', quantity: 1 });
      assert.equal(noReason.status, 400);
      const noExplain = await staff.agent.post('/api/adjustments').send({ batchId: String(batch._id), direction: 'decrease', quantity: 1, reason: 'Other' });
      assert.equal(noExplain.status, 400);
    });

    it('staff requests stay pending and do not change stock', async () => {
      const batch = await models.Batch.findOne({ lotNumber: 'LATE-EXP' });
      const before = batch.remainingQuantity;
      const res = await staff.agent.post('/api/adjustments').send({ batchId: String(batch._id), direction: 'decrease', quantity: 1, unit: 'strip', reason: 'Damaged', explanation: 'Wet carton' });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.status, 'pending');
      assert.equal(res.body.data.quantityBefore, before);
      assert.equal(res.body.data.quantityAfter, before - 10);
      assert.equal(await batchQty('LATE-EXP'), before);
      pendingId = res.body.data._id;
      assert.ok(await models.Notification.exists({ key: `PENDING_ADJUSTMENT:${pendingId}`, isResolved: false }));
    });

    it('staff cannot approve; an admin approves and the disposal is applied with audit records', async () => {
      assert.equal((await staff.agent.patch(`/api/adjustments/${pendingId}/approve`).send({})).status, 403);
      const before = await batchQty('LATE-EXP');
      const res = await admin.agent.patch(`/api/adjustments/${pendingId}/approve`).send({ notes: 'Checked' });
      assert.equal(res.status, 200, res.body.message);
      assert.equal(await batchQty('LATE-EXP'), before - 10);
      const txn = await models.StockTransaction.findOne({ adjustment: pendingId }).lean();
      assert.equal(txn.type, 'DISPOSAL');
      assert.ok(await models.AuditLog.exists({ action: 'APPROVE_ADJUSTMENT', referenceNo: res.body.data.adjustmentCode }));
      assert.ok(await models.AuditLog.exists({ action: 'DISPOSE', referenceNo: res.body.data.adjustmentCode }));
      assert.equal((await admin.agent.patch(`/api/adjustments/${pendingId}/approve`).send({})).status, 409, 'cannot approve twice');
      assert.ok(await models.Notification.exists({ key: `PENDING_ADJUSTMENT:${pendingId}`, isResolved: true }));
    });

    it('an admin cannot approve an adjustment they requested themselves', async () => {
      await models.Setting.updateOne({ _id: 'system' }, { $set: { adminAdjustmentsAutoApprove: false } });
      (await import('../src/services/settingsService.js')).invalidateSettingsCache();
      const batch = await models.Batch.findOne({ lotNumber: 'LATE-EXP' });
      const res = await admin.agent.post('/api/adjustments').send({ batchId: String(batch._id), direction: 'decrease', quantity: 1, reason: 'Counting Error', explanation: 'Recount difference' });
      assert.equal(res.body.data.status, 'pending');
      const self = await admin.agent.patch(`/api/adjustments/${res.body.data._id}/approve`).send({});
      assert.equal(self.status, 403);
      const other = await loginAs('admin2', PASSWORDS.admin2);
      const reject = await other.agent.patch(`/api/adjustments/${res.body.data._id}/reject`).send({ notes: 'Recount matched' });
      assert.equal(reject.status, 200);
      assert.ok(await models.AuditLog.exists({ action: 'REJECT_ADJUSTMENT' }));
    });

    it('expired stock is disposed through an adjustment and the batch is marked disposed', async () => {
      await models.Setting.updateOne({ _id: 'system' }, { $set: { adminAdjustmentsAutoApprove: true } });
      (await import('../src/services/settingsService.js')).invalidateSettingsCache();
      const expired = await models.Batch.findOne({ lotNumber: 'EXPIRED-LOT' });
      const res = await admin.agent.post('/api/adjustments').send({ batchId: String(expired._id), direction: 'decrease', quantity: 50, unit: 'tablet', reason: 'Expired' });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.status, 'approved');
      const b = await models.Batch.findById(expired._id).lean();
      assert.equal(b.remainingQuantity, 0);
      assert.equal(b.status, 'disposed');
    });

    it('cannot remove more than the batch holds', async () => {
      const batch = await models.Batch.findOne({ lotNumber: 'LATE-EXP' });
      const res = await staff.agent.post('/api/adjustments').send({ batchId: String(batch._id), direction: 'decrease', quantity: 999, unit: 'box', reason: 'Damaged' });
      assert.equal(res.status, 400);
    });
  });

  describe('Append-only logs', () => {
    it('rejects updates and deletes of audit, activity and transaction records at the model layer', async () => {
      const audit = await models.AuditLog.findOne();
      await assert.rejects(models.AuditLog.updateOne({ _id: audit._id }, { $set: { reason: 'tampered' } }), /append-only/);
      await assert.rejects(models.AuditLog.deleteOne({ _id: audit._id }), /append-only/);
      await assert.rejects(models.UserActivityLog.deleteMany({}), /append-only/);
      await assert.rejects(models.StockTransaction.findOneAndUpdate({}, { quantity: 1 }), /append-only/);
      audit.reason = 'tampered';
      await assert.rejects(audit.save(), /append-only/);
    });
  });

  describe('POS simulation & external integration API', () => {
    it('deducts stock per FEFO and is idempotent on requestId', async () => {
      const body = { requestId: 'TEST-POS-0001', customerName: 'Walk-in', items: [{ medicineId: medId, quantity: 1, unit: 'strip' }] };
      const before = (await admin.agent.get(`/api/medicines/${medId}`)).body.data.availableQuantity;
      const first = await staff.agent.post('/api/pos/checkout').send(body);
      assert.equal(first.status, 201, first.body.message);
      assert.equal(first.body.duplicate, false);
      assert.equal(first.body.data.totalAmount, 25);
      const linesAfterFirst = await models.StockTransaction.countDocuments({ externalReference: 'TEST-POS-0001' });
      assert.ok(linesAfterFirst >= 1);
      const second = await staff.agent.post('/api/pos/checkout').send(body);
      assert.equal(second.status, 200);
      assert.equal(second.body.duplicate, true);
      const after = (await admin.agent.get(`/api/medicines/${medId}`)).body.data.availableQuantity;
      assert.equal(after, before - 10, 'only deducted once');
      assert.equal(await models.StockTransaction.countDocuments({ externalReference: 'TEST-POS-0001' }), linesAfterFirst);
    });

    it('rejects POS requests that exceed stock without deducting anything', async () => {
      const before = (await admin.agent.get(`/api/medicines/${medId}`)).body.data.availableQuantity;
      const res = await staff.agent.post('/api/pos/checkout').send({ requestId: 'TEST-POS-0002', items: [{ medicineId: medId, quantity: 1, unit: 'strip' }, { medicineId: medId, quantity: 999, unit: 'box' }] });
      assert.equal(res.status, 400);
      const after = (await admin.agent.get(`/api/medicines/${medId}`)).body.data.availableQuantity;
      assert.equal(after, before);
    });

    it('requires a valid integration key for external systems', async () => {
      const body = { requestId: 'EXT-0001', items: [{ medicineId: medId, quantity: 1, unit: 'tablet' }] };
      assert.equal((await request(app).post('/api/integrations/inventory/deduct').send(body)).status, 401);
      assert.equal((await request(app).post('/api/integrations/inventory/deduct').set('X-Integration-Key', 'wrong').send(body)).status, 401);
      const ok = await request(app).post('/api/integrations/inventory/deduct').set('X-Integration-Key', process.env.POS_API_KEY).set('X-Integration-Source', 'EHR').send(body);
      assert.equal(ok.status, 201, ok.body.message);
      assert.equal(ok.body.data.source, 'EHR');
    });
  });

  describe('Suppliers', () => {
    it('supports create, read, update, search, archive and transaction history', async () => {
      const bad = await admin.agent.post('/api/suppliers').send({ name: 'Bad', contactPerson: 'A B', phone: 'abc', email: 'nope', address: 'short' });
      assert.equal(bad.status, 400);
      const res = await admin.agent.post('/api/suppliers').send({ name: 'Alpha Pharma', contactPerson: 'Alma Cruz', phone: '+63 912 345 6789', email: 'alpha@test.local', address: '10 Alpha St., Pasig City' });
      assert.equal(res.status, 201);
      const id = res.body.data._id;
      assert.equal((await admin.agent.post('/api/suppliers').send({ name: 'alpha pharma', contactPerson: 'X Y', phone: '+63 912 345 6789', email: 'x@test.local', address: '10 Alpha St.' })).status, 409);
      assert.equal((await admin.agent.put(`/api/suppliers/${id}`).send({ phone: '+63 999 000 1111' })).body.data.phone, '+63 999 000 1111');
      assert.equal((await admin.agent.get('/api/suppliers?search=alpha')).body.data.length, 1);
      assert.equal((await admin.agent.patch(`/api/suppliers/${id}/archive`)).status, 200);
      const archivedStockIn = await stockIn(staff.agent, { supplierId: id, lotNumber: 'ARCH', expirationDate: isoDays(100), quantity: 1 });
      assert.equal(archivedStockIn.status, 400);
      const detail = await admin.agent.get(`/api/suppliers/${supId}`);
      assert.ok(detail.body.data.transactions.length >= 3);
      assert.ok(detail.body.data.medicines.some((m) => String(m._id) === medId));
    });
  });
});
