// Shared test harness: isolated test database, app instance and fixtures.
process.env.NODE_ENV = 'test';

const { default: mongoose } = await import('mongoose');
const { default: request } = await import('supertest');
const { connectDB } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const models = await import('../src/models/index.js');
const { invalidateSettingsCache } = await import('../src/services/settingsService.js');
const { normaliseConversions } = await import('../src/services/unitService.js');

export { mongoose, request, models };
export const app = createApp();

export const PASSWORDS = { admin: 'Admin@Test2026!', admin2: 'Admin2@Test2026!', staff: 'Staff@Test2026!', viewer: 'Viewer@Test2026!' };

export async function setupDatabase() {
  await connectDB();
  const db = mongoose.connection.db;
  if (!db.databaseName.endsWith('_test')) throw new Error(`Refusing to wipe non-test database ${db.databaseName}`);
  await db.dropDatabase();
  for (const model of Object.values(mongoose.models)) await model.syncIndexes();
  invalidateSettingsCache();
  await models.Setting.create({ _id: 'system' });

  const mk = async (username, role, password, extra = {}) => {
    const u = new models.User({ fullName: `Test ${username}`, email: `${username}@test.local`, username, role, ...extra });
    await u.setPassword(password);
    await u.save();
    return u;
  };
  const users = {
    admin: await mk('admin', 'admin', PASSWORDS.admin),
    admin2: await mk('admin2', 'admin', PASSWORDS.admin2),
    staff: await mk('staff', 'staff', PASSWORDS.staff),
    viewer: await mk('viewer', 'viewer', PASSWORDS.viewer),
    bot: await mk('integration.bot', 'staff', 'Bot@Integration2026!'),
  };
  const supplier = await models.Supplier.create({
    supplierCode: 'SUP-T001', name: 'Test Supplier', contactPerson: 'Tess Ter', phone: '+63 2 8000 0000', email: 'supplier@test.local', address: '1 Test St., Manila',
  });
  const medicine = await models.Medicine.create({
    medicineCode: 'MED-T001', name: 'Paracetamol', genericName: 'Paracetamol', category: 'Analgesic', dosageForm: 'Tablet', strength: '500 mg',
    prescriptionClass: 'OTC', baseUnit: 'tablet', unitConversions: normaliseConversions('tablet', [{ unit: 'strip', factor: 10 }, { unit: 'box', factor: 100 }]),
    minimumStockLevel: 50, unitPrice: 2.5,
  });
  return { users, supplier, medicine };
}

export async function teardown() {
  await mongoose.disconnect();
}

/** Logs in and returns an agent that carries the session cookie, plus the bearer token. */
export async function loginAs(username, password) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ identifier: username, password });
  if (res.status !== 200) throw new Error(`login failed for ${username}: ${res.status} ${res.body.message}`);
  return { agent, token: res.body.data.token, user: res.body.data.user };
}

export const isoDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
