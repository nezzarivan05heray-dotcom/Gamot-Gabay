/**
 * Generates GamotGabay.postman_collection.json (Postman v2.1 format, also
 * importable by Insomnia and Thunder Client).
 *
 *   node postman/build-collection.mjs
 *
 * Every request carries pm.test assertions so the whole collection can be run
 * with the Postman Collection Runner (or newman) against a freshly seeded DB.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

// ---------- helpers ----------
const json = (obj) => ({ mode: 'raw', raw: JSON.stringify(obj, null, 2), options: { raw: { language: 'json' } } });
const tests = (...lines) => [{ listen: 'test', script: { type: 'text/javascript', exec: lines } }];
const pre = (...lines) => ({ listen: 'prerequest', script: { type: 'text/javascript', exec: lines } });
const status = (code) => `pm.test('Status is ${code}', () => pm.response.to.have.status(${code}));`;
const ok = (code = 200) => [status(code), "pm.test('success flag', () => pm.expect(pm.response.json().success).to.eql(" + (code < 400) + '));'];
const save = (name, path) => `pm.collectionVariables.set('${name}', pm.response.json().${path});`;

function url(path, query) {
  const [p] = path.split('?');
  const u = { raw: `{{baseUrl}}${path}`, host: ['{{baseUrl}}'], path: p.split('/').filter(Boolean) };
  if (query) {
    u.query = Object.entries(query).map(([key, value]) => ({ key, value: String(value) }));
    u.raw += `?${u.query.map((q) => `${q.key}=${q.value}`).join('&')}`;
  }
  return u;
}

/** A request item. `as` overrides the collection bearer token (e.g. staffToken). */
function req(name, method, path, { body, query, test = ok(), as, noAuth, headers = [], description, prerequest } = {}) {
  const request = { method, header: [...headers], url: url(path, query) };
  if (body !== undefined) {
    request.header.push({ key: 'Content-Type', value: 'application/json' });
    request.body = json(body);
  }
  if (noAuth) request.auth = { type: 'noauth' };
  else if (as) request.auth = { type: 'bearer', bearer: [{ key: 'token', value: `{{${as}}}`, type: 'string' }] };
  if (description) request.description = description;
  const event = tests(...test);
  if (prerequest) event.unshift(pre(...prerequest));
  return { name, event, request };
}
const folder = (name, description, item) => ({ name, description, item });

const loginTest = (varName) => [
  ...ok(),
  "const d = pm.response.json().data;",
  "pm.test('JWT returned', () => pm.expect(d.token).to.be.a('string'));",
  "pm.test('password hash never returned', () => pm.expect(d.user).to.not.have.property('passwordHash'));",
  `pm.collectionVariables.set('${varName}', d.token);`,
];

// ---------- the collection ----------
const collection = {
  info: {
    name: 'Gamot Gabay - Pharmacy Inventory API',
    _postman_id: '8e4f1c2a-6b1d-4c7e-9a43-2f5d0e7b9c11',
    description: [
      'REST API of the Gamot Gabay Pharmacy Inventory Management System (MERN).',
      '',
      'Run order: run the folders top to bottom (Collection Runner). Folder 01 signs in the admin, staff and viewer demo',
      'accounts and stores their JWTs in collection variables; later requests reuse them as Bearer tokens.',
      'IDs created along the way (medicineId, supplierId, batchId, ...) are captured automatically.',
      '',
      'Prerequisites: `npm run seed` (demo data) and `npm run dev` in /server. Set `integrationKey` to the POS_API_KEY',
      'value from server/.env before running folder 08 (it is intentionally left blank here so no secret is committed).',
    ].join('\n'),
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{adminToken}}', type: 'string' }] },
  event: [pre(
    // A unique suffix per run so names/lot numbers never collide with earlier runs.
    "if (!pm.collectionVariables.get('runId')) pm.collectionVariables.set('runId', Date.now().toString().slice(-7));",
    "const d = new Date(Date.now() + 400 * 864e5); pm.collectionVariables.set('futureExpiry', d.toISOString().slice(0, 10));",
    "const p = new Date(Date.now() - 2 * 864e5); pm.collectionVariables.set('pastDate', p.toISOString().slice(0, 10));",
  )],
  variable: [
    { key: 'baseUrl', value: 'http://localhost:5000/api' },
    { key: 'adminUser', value: 'admin' }, { key: 'adminPass', value: 'Admin@2026!' },
    { key: 'admin2User', value: 'jmercado' }, { key: 'admin2Pass', value: 'Admin2@2026!' },
    { key: 'staffUser', value: 'jdelacruz' }, { key: 'staffPass', value: 'Staff@2026!' },
    { key: 'viewerUser', value: 'auditor' }, { key: 'viewerPass', value: 'Viewer@2026!' },
    { key: 'integrationKey', value: '' },
    { key: 'forgedToken', value: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJmb3JnZWQiLCJyb2xlIjoiYWRtaW4ifQ.invalid-signature' },
    ...['adminToken', 'admin2Token', 'staffToken', 'viewerToken', 'runId', 'futureExpiry', 'pastDate', 'medicineId', 'supplierId',
      'batchId', 'adjustmentId', 'adjustmentId2', 'userId', 'staffUserId', 'activityId', 'auditId', 'notificationId', 'posRequestId']
      .map((key) => ({ key, value: '' })),
  ],
  item: [
    folder('00 Health', 'Public liveness probe.', [
      req('Health check', 'GET', '/health', { noAuth: true, test: [status(200), "pm.test('service name', () => pm.expect(pm.response.json().service).to.eql('gamot-gabay-api'));"] }),
    ]),

    folder('01 Authentication', 'JWT login (also sets an httpOnly cookie for the browser), session, validation and lockout behaviour.', [
      req('Login - admin', 'POST', '/auth/login', { noAuth: true, body: { identifier: '{{adminUser}}', password: '{{adminPass}}' }, test: loginTest('adminToken') }),
      req('Login - second admin', 'POST', '/auth/login', { noAuth: true, body: { identifier: '{{admin2User}}', password: '{{admin2Pass}}' }, test: loginTest('admin2Token') }),
      req('Login - staff', 'POST', '/auth/login', { noAuth: true, body: { identifier: '{{staffUser}}', password: '{{staffPass}}' }, test: [...loginTest('staffToken'), "pm.collectionVariables.set('staffUserId', pm.response.json().data.user._id);"] }),
      req('Login - viewer', 'POST', '/auth/login', { noAuth: true, body: { identifier: '{{viewerUser}}', password: '{{viewerPass}}' }, test: loginTest('viewerToken') }),
      req('Login - wrong password (401)', 'POST', '/auth/login', { noAuth: true, body: { identifier: '{{viewerUser}}', password: 'wrong-password' },
        test: [...ok(401), "pm.test('remaining attempts reported', () => pm.expect(pm.response.json().message).to.match(/attempt/i));"] }),
      req('Login - missing fields (400)', 'POST', '/auth/login', { noAuth: true, body: { identifier: '' }, test: [...ok(400), "pm.test('field errors listed', () => pm.expect(pm.response.json().details).to.be.an('array').that.is.not.empty);"] }),
      req('Login - NoSQL injection attempt (400)', 'POST', '/auth/login', { noAuth: true, body: { identifier: { $ne: null }, password: { $ne: null } }, test: ok(400),
        description: 'Operator objects are stripped/rejected before reaching MongoDB.' }),
      req('Current user (me)', 'GET', '/auth/me', { test: [...ok(), "pm.test('role is admin', () => pm.expect(pm.response.json().data.user.role).to.eql('admin'));"] }),
      req('Keep session alive (ping)', 'POST', '/auth/ping', { test: ok() }),
      req('Me with a forged token (401)', 'GET', '/auth/me', { as: 'forgedToken', test: ok(401),
        description: 'A tampered JWT is rejected (signature check). A Bearer header takes precedence over the browser cookie.' }),
    ]),

    folder('02 Medicines (CRUD)', 'Create, read, update and soft-archive (is_archived = true) medicine records. Stock is computed from batches.', [
      req('Medicine form options (meta)', 'GET', '/medicines/meta', { test: [...ok(), "pm.test('units listed', () => pm.expect(pm.response.json().data.units).to.include('tablet'));"] }),
      req('Create medicine', 'POST', '/medicines', {
        body: { name: 'Postman Cetirizine {{runId}}', genericName: 'Cetirizine Dihydrochloride', brandName: 'TestAllergy', category: 'Antihistamine', dosageForm: 'Tablet',
          strength: '10 mg', manufacturer: 'Demo Labs', prescriptionClass: 'OTC', baseUnit: 'tablet',
          unitConversions: [{ unit: 'tablet', factor: 1 }, { unit: 'strip', factor: 10 }, { unit: 'box', factor: 100 }], minimumStockLevel: 50, unitPrice: 4.5 },
        test: [...ok(201), save('medicineId', 'data._id'), "pm.test('code generated', () => pm.expect(pm.response.json().data.medicineCode).to.match(/^MED-/));"],
      }),
      req('Create medicine - invalid data (400)', 'POST', '/medicines', { body: { name: 'X', category: 'Not a category', minimumStockLevel: -5 }, test: ok(400) }),
      req('List medicines (search, filter, sort, paginate)', 'GET', '/medicines', { query: { search: 'Postman', sort: 'name', page: 1, limit: 10 },
        test: [...ok(), "pm.test('created medicine found', () => pm.expect(pm.response.json().data.map(m => m._id)).to.include(pm.collectionVariables.get('medicineId')));"] }),
      req('List low-stock medicines', 'GET', '/medicines', { query: { stockStatus: 'low_stock' }, test: ok() }),
      req('Get medicine by id', 'GET', '/medicines/{{medicineId}}', { test: [...ok(), "pm.test('has batches array', () => pm.expect(pm.response.json().data.batches).to.be.an('array'));"] }),
      req('Update medicine', 'PUT', '/medicines/{{medicineId}}', { body: { minimumStockLevel: 60, unitPrice: 5 },
        test: [...ok(), "pm.test('updated', () => pm.expect(pm.response.json().data.minimumStockLevel).to.eql(60));"] }),
      req('Get medicine - malformed id (404)', 'GET', '/medicines/not-an-id', { test: ok(404), description: 'Malformed ObjectIds are rejected before any database query.' }),
    ]),

    folder('03 Suppliers (CRUD)', 'Supplier records linked to medicines and batches.', [
      req('Create supplier', 'POST', '/suppliers', {
        body: { name: 'Postman Pharma Trading {{runId}}', contactPerson: 'Liza Ramos', phone: '+63 917 555 0101', email: 'orders{{runId}}@example.com', address: '12 Rizal Ave, Quezon City' },
        test: [...ok(201), save('supplierId', 'data._id')],
      }),
      req('List suppliers', 'GET', '/suppliers', { query: { search: 'Postman' }, test: ok() }),
      req('Get supplier', 'GET', '/suppliers/{{supplierId}}', { test: ok() }),
      req('Update supplier', 'PUT', '/suppliers/{{supplierId}}', { body: { contactPerson: 'Liza M. Ramos' }, test: ok() }),
    ]),

    folder('04 Stock-In / Stock-Out', 'Deliveries create batches (lot + expiry); releases are allocated FEFO/FIFO. Quantities convert to base units.', [
      req('Stock-in (2 boxes = 200 tablets)', 'POST', '/stock/in', {
        body: { medicineId: '{{medicineId}}', supplierId: '{{supplierId}}', lotNumber: 'PM-{{runId}}', expirationDate: '{{futureExpiry}}', quantity: 2, unit: 'box', purchaseCost: 600, remarks: 'Postman delivery' },
        test: [...ok(201), save('batchId', 'data.batch._id'), "pm.test('converted to 200 base units', () => pm.expect(pm.response.json().data.baseQuantity).to.eql(200));"],
      }),
      req('Stock-in - already expired (400)', 'POST', '/stock/in', {
        body: { medicineId: '{{medicineId}}', supplierId: '{{supplierId}}', lotNumber: 'PMX-{{runId}}', expirationDate: '{{pastDate}}', quantity: 1, unit: 'box' }, test: ok(400),
      }),
      req('Stock-out FEFO (3 strips = 30 tablets) - staff', 'POST', '/stock/out', { as: 'staffToken',
        body: { medicineId: '{{medicineId}}', quantity: 3, unit: 'strip', method: 'FEFO', recipient: 'Walk-in customer' },
        test: [...ok(201), "pm.test('30 tablets released', () => pm.expect(pm.response.json().data.baseQuantity).to.eql(30));"] }),
      req('Stock-out - more than available (400/409)', 'POST', '/stock/out', { body: { medicineId: '{{medicineId}}', quantity: 99999, unit: 'tablet' },
        test: ["pm.test('rejected', () => pm.expect(pm.response.code).to.be.oneOf([400, 409]));", "pm.test('success false', () => pm.expect(pm.response.json().success).to.eql(false));"] }),
      req('FEFO batch recommendation', 'GET', '/medicines/{{medicineId}}/recommendation', { query: { quantity: 10 }, test: ok() }),
      req('Transaction history', 'GET', '/stock/transactions', { query: { medicine: '{{medicineId}}' },
        test: [...ok(), "pm.test('stock-in and stock-out recorded', () => pm.expect(pm.response.json().data.length).to.be.at.least(2));"] }),
    ]),

    folder('05 Batches', 'Batch / lot tracking with expiry status.', [
      req('List batches', 'GET', '/batches', { query: { medicine: '{{medicineId}}' }, test: ok() }),
      req('Get batch', 'GET', '/batches/{{batchId}}', { test: [...ok(), "pm.test('170 tablets left', () => pm.expect(pm.response.json().data.remainingQuantity).to.eql(170));"] }),
      req('Update batch (admin, reason required)', 'PUT', '/batches/{{batchId}}', { body: { notes: 'Shelf B-2', reason: 'Recorded storage location' }, test: ok() }),
      req('Update batch - no reason (400)', 'PUT', '/batches/{{batchId}}', { body: { notes: 'x' }, test: ok(400) }),
    ]),

    folder('06 Adjustments & Disposal', 'Staff requests need admin approval; nobody can approve their own request.', [
      req('Staff requests adjustment (pending)', 'POST', '/adjustments', { as: 'staffToken',
        body: { batchId: '{{batchId}}', direction: 'decrease', quantity: 5, unit: 'tablet', reason: 'Damaged', explanation: 'Crushed blister' },
        test: [...ok(201), save('adjustmentId', 'data._id'), "pm.test('pending', () => pm.expect(pm.response.json().data.status).to.eql('pending'));"] }),
      req('Staff cannot approve (403)', 'PATCH', '/adjustments/{{adjustmentId}}/approve', { as: 'staffToken', body: {}, test: ok(403) }),
      req('Admin approves adjustment', 'PATCH', '/adjustments/{{adjustmentId}}/approve', { body: { notes: 'Verified on shelf' },
        test: [...ok(), "pm.test('approved', () => pm.expect(pm.response.json().data.status).to.eql('approved'));"] }),
      req('Staff requests another adjustment', 'POST', '/adjustments', { as: 'staffToken',
        body: { batchId: '{{batchId}}', direction: 'decrease', quantity: 2, unit: 'tablet', reason: 'Other', explanation: 'Sample for testing' },
        test: [...ok(201), save('adjustmentId2', 'data._id')] }),
      req('Admin rejects adjustment', 'PATCH', '/adjustments/{{adjustmentId2}}/reject', { body: { notes: 'Samples must not come from saleable stock' },
        test: [...ok(), "pm.test('rejected', () => pm.expect(pm.response.json().data.status).to.eql('rejected'));"] }),
      req('Adjustment without explanation (400)', 'POST', '/adjustments', { as: 'staffToken', body: { batchId: '{{batchId}}', direction: 'decrease', quantity: 1, reason: 'Other' }, test: ok(400) }),
      req('List adjustments', 'GET', '/adjustments', { query: { status: 'pending' }, test: ok() }),
    ]),

    folder('07 POS checkout (simulated)', 'Each checkout carries an idempotency key (requestId); replaying it never deducts twice.', [
      req('POS checkout', 'POST', '/pos/checkout', { as: 'staffToken',
        prerequest: ["pm.collectionVariables.set('posRequestId', 'PM-' + Date.now());"],
        body: { requestId: '{{posRequestId}}', customerName: 'Walk-in', items: [{ medicineId: '{{medicineId}}', quantity: 1, unit: 'strip' }] },
        test: [...ok(201), "pm.test('not a duplicate', () => pm.expect(pm.response.json().duplicate).to.eql(false));"] }),
      req('POS checkout - replay same requestId (idempotent)', 'POST', '/pos/checkout', { as: 'staffToken',
        body: { requestId: '{{posRequestId}}', customerName: 'Walk-in', items: [{ medicineId: '{{medicineId}}', quantity: 1, unit: 'strip' }] },
        test: [status(200), "pm.test('flagged duplicate, no second deduction', () => pm.expect(pm.response.json().duplicate).to.eql(true));"] }),
      req('Stock after POS = 155 tablets', 'GET', '/batches/{{batchId}}', { test: [...ok(), "pm.test('deducted once only', () => pm.expect(pm.response.json().data.remainingQuantity).to.eql(155));"] }),
      req('List POS transactions', 'GET', '/pos/transactions', { test: ok() }),
    ]),

    folder('08 Integration API (API key)', 'Secure deduction endpoint for an external POS/EHR. No third-party system is connected; this is the documented contract.', [
      req('Deduct without API key (401)', 'POST', '/integrations/inventory/deduct', { noAuth: true,
        body: { requestId: 'EXT-NOKEY-1', items: [{ medicineId: '{{medicineId}}', quantity: 1 }] }, test: ok(401) }),
      req('Deduct with API key', 'POST', '/integrations/inventory/deduct', { noAuth: true,
        headers: [{ key: 'X-Integration-Key', value: '{{integrationKey}}' }],
        prerequest: ["pm.collectionVariables.set('extRequestId', 'EXT-' + Date.now());"],
        body: { requestId: '{{extRequestId}}', items: [{ medicineId: '{{medicineId}}', quantity: 1, unit: 'tablet' }] },
        description: 'Set the collection variable integrationKey to POS_API_KEY from server/.env first.',
        test: [...ok(201)] }),
    ]),

    folder('09 Users & RBAC', 'Admin-only account management. Public self-registration does not exist.', [
      req('Admin registers a staff account', 'POST', '/users', {
        body: { fullName: 'Postman Tester {{runId}}', email: 'tester{{runId}}@example.com', username: 'tester{{runId}}', password: 'Temp@Pass2026', confirmPassword: 'Temp@Pass2026', role: 'staff' },
        test: [...ok(201), save('userId', 'data._id'), "pm.test('must change password', () => pm.expect(pm.response.json().data.mustChangePassword).to.eql(true));"] }),
      req('Register - weak password (400)', 'POST', '/users', {
        body: { fullName: 'Weak Pw', email: 'weak{{runId}}@example.com', username: 'weak{{runId}}', password: 'password', confirmPassword: 'password', role: 'staff' }, test: ok(400) }),
      req('Register - duplicate username (409)', 'POST', '/users', {
        body: { fullName: 'Dup User', email: 'dup{{runId}}@example.com', username: 'tester{{runId}}', password: 'Temp@Pass2026', confirmPassword: 'Temp@Pass2026', role: 'staff' }, test: ok(409) }),
      req('List users', 'GET', '/users', { query: { role: 'staff' }, test: ok() }),
      req('Get user', 'GET', '/users/{{userId}}', { test: ok() }),
      req('Change role to viewer', 'PUT', '/users/{{userId}}', { body: { role: 'viewer' }, test: ok() }),
      req('Deactivate user', 'PATCH', '/users/{{userId}}/status', { body: { isActive: false }, test: ok() }),
      req('Reactivate user', 'PATCH', '/users/{{userId}}/status', { body: { isActive: true }, test: ok() }),
      req('Reset password', 'POST', '/users/{{userId}}/reset-password', { body: { newPassword: 'Reset@Pass2026', confirmPassword: 'Reset@Pass2026' }, test: ok() }),
      req('Unlock account', 'POST', '/users/{{userId}}/unlock', { test: ok() }),
      req('Staff cannot list users (403)', 'GET', '/users', { as: 'staffToken', test: ok(403) }),
      req('Staff cannot create medicine (403)', 'POST', '/medicines', { as: 'staffToken', body: { name: 'Nope' }, test: ok(403) }),
      req('Viewer cannot stock-in (403)', 'POST', '/stock/in', { as: 'viewerToken', body: {}, test: ok(403) }),
      req('Staff cannot read audit trail (403)', 'GET', '/audit-logs', { as: 'staffToken', test: ok(403) }),
    ]),

    folder('10 Activity history & audit trail', 'Append-only logs. There are no update or delete endpoints.', [
      req('User activity history (filters)', 'GET', '/activity', { query: { module: 'Stock-Out', limit: 5 }, test: [...ok(), "pm.collectionVariables.set('activityId', pm.response.json().data[0]._id);"] }),
      req('Activity detail', 'GET', '/activity/{{activityId}}', { test: ok() }),
      req('One user\'s history', 'GET', '/activity/user/{{staffUserId}}', { test: ok() }),
      req('Staff sees only own activity', 'GET', '/activity', { as: 'staffToken', test: [...ok(), "pm.test('only own rows', () => pm.response.json().data.forEach(a => pm.expect(a.user).to.eql(pm.collectionVariables.get('staffUserId'))));"] }),
      req('Inventory audit trail', 'GET', '/audit-logs', { query: { medicine: '{{medicineId}}' }, test: [...ok(), "pm.collectionVariables.set('auditId', pm.response.json().data[0]._id);"] }),
      req('Audit record detail', 'GET', '/audit-logs/{{auditId}}', { test: ok() }),
      req('Audit records cannot be deleted (404)', 'DELETE', '/audit-logs/{{auditId}}', { test: [status(404)] }),
    ]),

    folder('11 Notifications', 'Low/out-of-stock, near-expiry (90/60/30), expired, slow-moving and pending-approval alerts.', [
      req('Recompute alerts now', 'POST', '/notifications/refresh', { test: ok() }),
      req('List notifications', 'GET', '/notifications', { test: [...ok(), "const d = pm.response.json().data; if (d.length) pm.collectionVariables.set('notificationId', d[0]._id);"] }),
      req('Unread count', 'GET', '/notifications/unread-count', { test: ok() }),
      req('Mark one as read', 'PATCH', '/notifications/{{notificationId}}/read', { test: ok() }),
      req('Mark one as unread', 'PATCH', '/notifications/{{notificationId}}/unread', { test: ok() }),
    ]),

    folder('12 Dashboard, reports & settings', 'All numbers come from MongoDB aggregations.', [
      req('Dashboard summary', 'GET', '/dashboard', { test: [...ok(), "pm.test('8 summary figures', () => pm.expect(Object.keys(pm.response.json().data.summary).length).to.be.at.least(8));"] }),
      req('Available reports', 'GET', '/reports', { test: [...ok(), "pm.test('12 reports', () => pm.expect(pm.response.json().data.length).to.eql(12));"] }),
      req('Report - current inventory', 'GET', '/reports/inventory', { test: ok() }),
      req('Report - near expiry', 'GET', '/reports/near-expiry', { test: ok() }),
      req('Report - low stock as CSV', 'GET', '/reports/low-stock', { query: { format: 'csv' },
        test: [status(200), "pm.test('CSV content type', () => pm.expect(pm.response.headers.get('Content-Type')).to.include('text/csv'));"] }),
      req('Get settings', 'GET', '/settings', { test: [...ok(), "pm.test('expiry tiers', () => pm.expect(pm.response.json().data.expiryAlertThresholds).to.be.an('array'));"] }),
      req('Update settings (admin)', 'PUT', '/settings', { body: { expiryAlertThresholds: [90, 60, 30], sessionTimeoutMinutes: 15 }, test: ok() }),
      req('Staff cannot update settings (403)', 'PUT', '/settings', { as: 'staffToken', body: { sessionTimeoutMinutes: 30 }, test: ok(403) }),
    ]),

    folder('13 Archive & clean-up', 'Soft delete keeps history intact.', [
      req('Archive medicine (soft delete)', 'PATCH', '/medicines/{{medicineId}}/archive', { test: [...ok(), "pm.test('is_archived', () => pm.expect(pm.response.json().data.is_archived).to.eql(true));"] }),
      req('Archived medicine hidden from active list', 'GET', '/medicines', { query: { search: 'Postman Cetirizine {{runId}}' },
        test: [...ok(), "pm.test('not listed', () => pm.expect(pm.response.json().data.map(m => m._id)).to.not.include(pm.collectionVariables.get('medicineId')));"] }),
      req('Restore medicine', 'PATCH', '/medicines/{{medicineId}}/restore', { test: ok() }),
      req('Archive supplier', 'PATCH', '/suppliers/{{supplierId}}/archive', { test: ok() }),
      req('Logout', 'POST', '/auth/logout', { test: ok() }),
      req('Token rejected after logout (401)', 'GET', '/auth/me', { test: ok(401) }),
    ]),
  ],
};

const out = join(here, 'GamotGabay.postman_collection.json');
writeFileSync(out, `${JSON.stringify(collection, null, 2)}\n`);
console.log(`Wrote ${out} (${collection.item.reduce((n, f) => n + f.item.length, 0)} requests)`);
