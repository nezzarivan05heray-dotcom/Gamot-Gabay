/**
 * Seeds the Gamot Gabay database with realistic SAMPLE data for development and demonstration.
 * WARNING: this wipes the configured database. It refuses to run when NODE_ENV=production.
 *
 *   npm run seed
 *
 * All stock movements are created through the real inventory services, so batch quantities,
 * stock transactions, audit logs and activity logs are consistent with each other.
 */
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import * as models from '../src/models/index.js';
import { stockIn, deductStock, createAdjustment, applyAdjustment, rejectAdjustment, processPosDeduction } from '../src/services/inventoryService.js';
import { normaliseConversions } from '../src/services/unitService.js';
import { recordAudit } from '../src/services/auditService.js';
import { logActivity } from '../src/services/activityService.js';
import { refreshInventoryAlerts } from '../src/services/notificationService.js';
import { invalidateSettingsCache } from '../src/services/settingsService.js';

const { User, Medicine, Supplier, Setting, nextSequence } = models;
const DAY = 86400000;
const now = Date.now();
const daysAgo = (n, hour = 9) => {
  const d = new Date(now - n * DAY);
  d.setHours(hour, Math.floor(Math.random() * 59), 0, 0);
  return d;
};
const daysAhead = (n) => {
  const d = new Date(now + n * DAY);
  d.setHours(0, 0, 0, 0);
  return d;
};

// Deterministic pseudo-random so repeated seeds look the same.
let seed = 20261216;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));

export const DEMO_ACCOUNTS = [
  { fullName: 'Maria Clara Santos, RPh', email: 'admin@gamotgabay.local', username: 'admin', password: 'Admin@2026!', role: 'admin' },
  { fullName: 'Jose Rizal Mercado, RPh', email: 'jmercado@gamotgabay.local', username: 'jmercado', password: 'Admin2@2026!', role: 'admin' },
  { fullName: 'Juan Dela Cruz', email: 'jdelacruz@gamotgabay.local', username: 'jdelacruz', password: 'Staff@2026!', role: 'staff' },
  { fullName: 'Ana Reyes', email: 'areyes@gamotgabay.local', username: 'areyes', password: 'Staff2@2026!', role: 'staff' },
  { fullName: 'Roberto Lim', email: 'rlim@gamotgabay.local', username: 'auditor', password: 'Viewer@2026!', role: 'viewer' },
  { fullName: 'Pedro Garcia', email: 'pgarcia@gamotgabay.local', username: 'pgarcia', password: 'Former@2026!', role: 'staff', isActive: false },
];

const SUPPLIERS = [
  { name: 'MedLine Pharma Distributors', contactPerson: 'Carmela Villanueva', phone: '+63 2 8721 4410', email: 'orders@medline-pharma.example', address: '1123 E. Rodriguez Sr. Ave., Quezon City, Metro Manila' },
  { name: 'Luzon Generics Trading Corp.', contactPerson: 'Ramon Bautista', phone: '+63 917 555 0192', email: 'sales@luzongenerics.example', address: 'Lot 7 Km. 21 Aguinaldo Hwy., Imus, Cavite' },
  { name: 'Metro Health Supply Co.', contactPerson: 'Liza Fernandez', phone: '+63 2 8890 3321', email: 'support@metrohealthsupply.example', address: '45 Shaw Blvd., Mandaluyong City, Metro Manila' },
  { name: 'PhilCare Pharmaceutical Distribution', contactPerson: 'Dennis Aquino', phone: '+63 918 222 7741', email: 'philcare.orders@philcare-dist.example', address: '88 J.P. Laurel Ave., Davao City' },
  { name: 'Visayas MedSource Inc.', contactPerson: 'Grace Tan', phone: '+63 32 255 9087', email: 'grace.tan@visayasmedsource.example', address: '2F Arcenas Bldg., Osmeña Blvd., Cebu City' },
  { name: 'Old Town Drug Wholesale', contactPerson: 'Felipe Ramos', phone: '+63 2 8244 1188', email: 'oldtown@drugwholesale.example', address: '310 Ongpin St., Binondo, Manila', archived: true },
];

const tabletPack = (strip = 10, box = 100) => [{ unit: 'strip', factor: strip }, { unit: 'box', factor: box }, { unit: 'carton', factor: box * 10 }];
const MEDICINES = [
  { name: 'Paracetamol', genericName: 'Paracetamol', brandName: 'Pyrexol', category: 'Analgesic', dosageForm: 'Tablet', strength: '500 mg', manufacturer: 'Mabuhay Pharma Labs', prescriptionClass: 'OTC', baseUnit: 'tablet', conv: tabletPack(), min: 300, price: 2.5, desc: 'Fever and mild-to-moderate pain relief.' },
  { name: 'Ibuprofen', genericName: 'Ibuprofen', brandName: 'Dolorex', category: 'Anti-inflammatory', dosageForm: 'Tablet', strength: '400 mg', manufacturer: 'Mabuhay Pharma Labs', prescriptionClass: 'OTC', baseUnit: 'tablet', conv: tabletPack(), min: 200, price: 4.0, desc: 'NSAID for pain, inflammation and fever.' },
  { name: 'Amoxicillin', genericName: 'Amoxicillin Trihydrate', brandName: 'Amoxiphil', category: 'Antibiotic', dosageForm: 'Capsule', strength: '500 mg', manufacturer: 'Kalinga Therapeutics', prescriptionClass: 'Rx', baseUnit: 'capsule', conv: tabletPack(), min: 200, price: 6.5, desc: 'Broad-spectrum penicillin antibiotic.' },
  { name: 'Cefalexin', genericName: 'Cefalexin Monohydrate', brandName: 'Cefaphil', category: 'Antibiotic', dosageForm: 'Capsule', strength: '500 mg', manufacturer: 'Kalinga Therapeutics', prescriptionClass: 'Rx', baseUnit: 'capsule', conv: tabletPack(), min: 150, price: 9.0, desc: 'First-generation cephalosporin.' },
  { name: 'Azithromycin', genericName: 'Azithromycin Dihydrate', brandName: 'Azitrol', category: 'Antibiotic', dosageForm: 'Tablet', strength: '500 mg', manufacturer: 'Bayanihan Biotech', prescriptionClass: 'Rx', baseUnit: 'tablet', conv: [{ unit: 'strip', factor: 3 }, { unit: 'box', factor: 30 }], min: 60, price: 38.0, desc: 'Macrolide antibiotic, 3-day course.' },
  { name: 'Losartan Potassium', genericName: 'Losartan Potassium', brandName: 'Cardiotan', category: 'Antihypertensive', dosageForm: 'Tablet', strength: '50 mg', manufacturer: 'Bayanihan Biotech', prescriptionClass: 'Rx', baseUnit: 'tablet', conv: tabletPack(), min: 300, price: 7.5, desc: 'Angiotensin II receptor blocker.' },
  { name: 'Amlodipine', genericName: 'Amlodipine Besilate', brandName: 'Norvasol', category: 'Antihypertensive', dosageForm: 'Tablet', strength: '5 mg', manufacturer: 'Mabuhay Pharma Labs', prescriptionClass: 'Rx', baseUnit: 'tablet', conv: tabletPack(), min: 300, price: 5.0, desc: 'Calcium-channel blocker.' },
  { name: 'Metformin', genericName: 'Metformin Hydrochloride', brandName: 'Glucophil', category: 'Antidiabetic', dosageForm: 'Tablet', strength: '500 mg', manufacturer: 'Kalinga Therapeutics', prescriptionClass: 'Rx', baseUnit: 'tablet', conv: tabletPack(), min: 400, price: 3.5, desc: 'First-line oral antidiabetic.' },
  { name: 'Cetirizine', genericName: 'Cetirizine Dihydrochloride', brandName: 'Allerfree', category: 'Antihistamine', dosageForm: 'Tablet', strength: '10 mg', manufacturer: 'Isla Generics', prescriptionClass: 'OTC', baseUnit: 'tablet', conv: tabletPack(), min: 150, price: 4.5, desc: 'Non-drowsy antihistamine.' },
  { name: 'Loratadine', genericName: 'Loratadine', brandName: 'Claritin-L', category: 'Antihistamine', dosageForm: 'Tablet', strength: '10 mg', manufacturer: 'Isla Generics', prescriptionClass: 'OTC', baseUnit: 'tablet', conv: tabletPack(), min: 150, price: 5.5, desc: 'Long-acting antihistamine.' },
  { name: 'Omeprazole', genericName: 'Omeprazole', brandName: 'Gastrozol', category: 'Antacid / GI', dosageForm: 'Capsule', strength: '20 mg', manufacturer: 'Bayanihan Biotech', prescriptionClass: 'Rx', baseUnit: 'capsule', conv: tabletPack(), min: 200, price: 8.0, desc: 'Proton-pump inhibitor.' },
  { name: 'Aluminum Hydroxide + Magnesium Hydroxide', genericName: 'Aluminum Hydroxide + Magnesium Hydroxide', brandName: 'Antacidol', category: 'Antacid / GI', dosageForm: 'Suspension', strength: '200 mg/100 mg per 5 mL', manufacturer: 'Isla Generics', prescriptionClass: 'OTC', baseUnit: 'bottle', conv: [{ unit: 'carton', factor: 24 }], min: 24, price: 135.0, desc: '120 mL bottle antacid suspension.' },
  { name: 'Salbutamol', genericName: 'Salbutamol Sulfate', brandName: 'Ventiphil', category: 'Respiratory', dosageForm: 'Syrup', strength: '2 mg/5 mL', manufacturer: 'Kalinga Therapeutics', prescriptionClass: 'Rx', baseUnit: 'bottle', conv: [{ unit: 'carton', factor: 24 }], min: 20, price: 95.0, desc: '60 mL bronchodilator syrup.' },
  { name: 'Ascorbic Acid', genericName: 'Ascorbic Acid', brandName: 'C-Shield', category: 'Vitamins & Supplements', dosageForm: 'Tablet', strength: '500 mg', manufacturer: 'Mabuhay Pharma Labs', prescriptionClass: 'OTC', baseUnit: 'tablet', conv: tabletPack(), min: 300, price: 3.0, desc: 'Vitamin C supplement.' },
  { name: 'Multivitamins + Iron', genericName: 'Multivitamins + Iron', brandName: 'VitaGabay', category: 'Vitamins & Supplements', dosageForm: 'Capsule', strength: '1 capsule', manufacturer: 'Isla Generics', prescriptionClass: 'OTC', baseUnit: 'capsule', conv: [{ unit: 'pack', factor: 30 }, { unit: 'box', factor: 90 }], min: 90, price: 7.0, desc: 'Daily multivitamin with iron.' },
  { name: 'Mefenamic Acid', genericName: 'Mefenamic Acid', brandName: 'Dolomef', category: 'Analgesic', dosageForm: 'Capsule', strength: '500 mg', manufacturer: 'Mabuhay Pharma Labs', prescriptionClass: 'OTC', baseUnit: 'capsule', conv: tabletPack(), min: 200, price: 3.5, desc: 'NSAID for dysmenorrhea and pain.' },
  { name: 'Ambroxol', genericName: 'Ambroxol Hydrochloride', brandName: 'Mucolyte', category: 'Respiratory', dosageForm: 'Tablet', strength: '30 mg', manufacturer: 'Bayanihan Biotech', prescriptionClass: 'OTC', baseUnit: 'tablet', conv: tabletPack(), min: 100, price: 4.0, desc: 'Mucolytic expectorant.' },
  { name: 'Hydrocortisone', genericName: 'Hydrocortisone Acetate', brandName: 'Dermacort', category: 'Dermatological', dosageForm: 'Cream', strength: '1% w/w, 15 g', manufacturer: 'Isla Generics', prescriptionClass: 'OTC', baseUnit: 'tube', conv: [{ unit: 'box', factor: 10 }], min: 10, price: 120.0, desc: 'Topical corticosteroid.' },
  { name: 'Povidone-Iodine', genericName: 'Povidone-Iodine', brandName: 'Iodisept', category: 'Antiseptic', dosageForm: 'Solution', strength: '10%, 60 mL', manufacturer: 'Isla Generics', prescriptionClass: 'OTC', baseUnit: 'bottle', conv: [{ unit: 'carton', factor: 48 }], min: 12, price: 85.0, desc: 'Topical antiseptic solution.' },
  { name: 'Atorvastatin', genericName: 'Atorvastatin Calcium', brandName: 'Lipigard', category: 'Cardiovascular', dosageForm: 'Tablet', strength: '20 mg', manufacturer: 'Bayanihan Biotech', prescriptionClass: 'Rx', baseUnit: 'tablet', conv: tabletPack(), min: 200, price: 12.0, desc: 'HMG-CoA reductase inhibitor.' },
  { name: 'Clopidogrel', genericName: 'Clopidogrel Bisulfate', brandName: 'Plavigab', category: 'Cardiovascular', dosageForm: 'Tablet', strength: '75 mg', manufacturer: 'Kalinga Therapeutics', prescriptionClass: 'Rx', baseUnit: 'tablet', conv: tabletPack(), min: 100, price: 15.0, desc: 'Antiplatelet agent.' },
  { name: 'Tramadol', genericName: 'Tramadol Hydrochloride', brandName: 'Tramacare', category: 'Analgesic', dosageForm: 'Capsule', strength: '50 mg', manufacturer: 'Kalinga Therapeutics', prescriptionClass: 'Rx-Controlled', baseUnit: 'capsule', conv: tabletPack(), min: 50, price: 18.0, desc: 'Opioid analgesic (dangerous drug - requires S2 prescription).' },
];

/**
 * Batch plan per medicine: [supplierIndex, daysAgoReceived, expiresInDays, quantity, unit, costPerUnit]
 */
const BATCH_PLAN = {
  Paracetamol: [[0, 150, 20, 10, 'box', 180], [1, 70, 400, 12, 'box', 175], [0, 12, 560, 8, 'box', 182]],
  Ibuprofen: [[1, 120, 300, 6, 'box', 260], [2, 20, 520, 4, 'box', 265]],
  Amoxicillin: [[2, 140, 45, 5, 'box', 420], [0, 40, 480, 6, 'box', 430]],
  Cefalexin: [[2, 100, 220, 3, 'box', 610]],
  Azithromycin: [[3, 90, 75, 6, 'box', 980]],
  'Losartan Potassium': [[1, 160, 85, 8, 'box', 480], [1, 30, 600, 10, 'box', 470]],
  Amlodipine: [[0, 110, 380, 9, 'box', 300]],
  Metformin: [[1, 130, 260, 10, 'box', 210], [4, 15, 640, 10, 'box', 205]],
  Cetirizine: [[4, 95, 310, 5, 'box', 260]],
  Loratadine: [[4, 80, 55, 3, 'box', 320]],
  Omeprazole: [[3, 60, 410, 6, 'box', 500]],
  'Aluminum Hydroxide + Magnesium Hydroxide': [[2, 75, 360, 2, 'carton', 2600]],
  Salbutamol: [[3, 85, 28, 2, 'carton', 1800]],
  'Ascorbic Acid': [[0, 125, 500, 8, 'box', 170]],
  'Multivitamins + Iron': [[4, 100, 290, 6, 'box', 430]],
  'Mefenamic Acid': [[1, 200, -10, 4, 'box', 190], [1, 50, 420, 6, 'box', 195]],
  Ambroxol: [[2, 210, -25, 2, 'box', 230], [2, 45, 470, 3, 'box', 235]],
  Hydrocortisone: [[3, 170, 330, 4, 'box', 820]],
  'Povidone-Iodine': [[0, 105, 700, 1, 'carton', 3400]],
  Atorvastatin: [[4, 115, 540, 5, 'box', 700]],
  Clopidogrel: [],
  Tramadol: [[3, 100, 400, 1, 'box', 1200]],
};

// Average base units released per day over the last 30 days.
const DAILY_DEMAND = {
  Paracetamol: 48, Ibuprofen: 22, Amoxicillin: 21, Cefalexin: 9, Azithromycin: 4, 'Losartan Potassium': 30, Amlodipine: 24,
  Metformin: 38, Cetirizine: 12, Loratadine: 8, Omeprazole: 14, 'Aluminum Hydroxide + Magnesium Hydroxide': 1, Salbutamol: 1,
  'Ascorbic Acid': 18, 'Multivitamins + Iron': 10, 'Mefenamic Acid': 15, Ambroxol: 7, Atorvastatin: 11, Tramadol: 4,
};

async function main() {
  if (env.isProduction) throw new Error('Refusing to seed a production database.');
  await connectDB();
  const db = mongoose.connection.db;
  console.log(`Seeding ${db.databaseName} ...`);
  await db.dropDatabase();
  for (const model of Object.values(mongoose.models)) {
    await model.createCollection();
    await model.syncIndexes();
  }
  invalidateSettingsCache();
  await Setting.create({ _id: 'system', pharmacyName: 'Gamot Gabay Pharmacy – Main Branch', expiryAlertThresholds: [90, 60, 30], defaultRotationMethod: 'FEFO', slowMovingDays: 60, sessionTimeoutMinutes: env.sessionTimeoutMinutes });

  // ---- Users ----
  const users = {};
  const adminSeed = DEMO_ACCOUNTS[0];
  for (const a of DEMO_ACCOUNTS) {
    const u = new User({ fullName: a.fullName, email: a.email, username: a.username, role: a.role, isActive: a.isActive ?? true, createdBy: users.admin?._id || null, lastLoginAt: daysAgo(randInt(0, 3)) });
    await u.setPassword(a.password);
    u.createdAt = daysAgo(a.username === adminSeed.username ? 220 : 210);
    await u.save();
    users[a.username] = u;
  }
  const bot = new User({ fullName: 'POS Integration Service', email: 'integration@gamotgabay.local', username: 'integration.bot', role: 'staff', createdBy: users.admin._id });
  await bot.setPassword(`${crypto.randomBytes(24).toString('base64')}aA1!`);
  await bot.save();
  users.bot = bot;

  const fakeReq = (ip) => ({ headers: { 'user-agent': 'Seed script (sample data)' }, ip, socket: {} });
  const adminReq = fakeReq('127.0.0.1');
  for (const a of DEMO_ACCOUNTS.slice(1)) {
    await logActivity({ req: adminReq, user: users.admin, action: 'USER_CREATED', module: 'Users', description: `Created ${a.role} account @${a.username}`, targetId: users[a.username]._id, targetModel: 'User', newValues: { fullName: a.fullName, email: a.email, role: a.role }, timestamp: daysAgo(210, 10) });
  }
  await logActivity({ req: adminReq, user: users.admin, action: 'USER_DEACTIVATED', module: 'Users', description: 'Deactivated account @pgarcia (resigned)', targetId: users.pgarcia._id, targetModel: 'User', previousValues: { isActive: true }, newValues: { isActive: false }, timestamp: daysAgo(40, 16) });

  // ---- Suppliers ----
  const suppliers = [];
  for (const s of SUPPLIERS) {
    const sup = await Supplier.create({ ...s, is_archived: Boolean(s.archived), archivedAt: s.archived ? daysAgo(90) : null, supplierCode: await nextSequence('supplier', 'SUP', 4), createdBy: users.admin._id, updatedBy: users.admin._id });
    suppliers.push(sup);
    await logActivity({ req: adminReq, user: users.admin, action: 'SUPPLIER_CREATED', module: 'Suppliers', description: `Added supplier ${sup.name} (${sup.supplierCode})`, targetId: sup._id, targetModel: 'Supplier', timestamp: daysAgo(205, 11) });
  }

  // ---- Medicines ----
  const meds = {};
  let barcode = 4800001000017;
  for (const m of MEDICINES) {
    const medicineCode = await nextSequence('medicine', 'MED', 4);
    const med = await Medicine.create({
      medicineCode, name: m.name, genericName: m.genericName, brandName: m.brandName, category: m.category, dosageForm: m.dosageForm,
      strength: m.strength, manufacturer: m.manufacturer, prescriptionClass: m.prescriptionClass, baseUnit: m.baseUnit,
      unitConversions: normaliseConversions(m.baseUnit, m.conv), minimumStockLevel: m.min, unitPrice: m.price, description: m.desc,
      barcode: String(barcode += 13), createdBy: users.admin._id, updatedBy: users.admin._id,
    });
    meds[m.name] = med;
    const at = daysAgo(randInt(200, 215), 10);
    await recordAudit({ user: users.admin, action: 'ADD', medicine: med, reason: 'Medicine record created', referenceNo: medicineCode, timestamp: at });
    await logActivity({ req: adminReq, user: users.admin, action: 'MEDICINE_CREATED', module: 'Medicines', description: `Created medicine ${med.name} ${med.strength} (${medicineCode})`, targetId: med._id, targetModel: 'Medicine', timestamp: at });
  }

  // ---- Chronological events (deliveries + releases) ----
  const events = [];
  let lot = 1000;
  for (const [name, plan] of Object.entries(BATCH_PLAN)) {
    for (const [si, ago, expIn, qty, unit, cost] of plan) {
      const prefix = name.replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase();
      events.push({ at: daysAgo(ago, 8), kind: 'in', name, supplier: suppliers[si], lotNumber: `${prefix}${String(new Date(now - ago * DAY).getFullYear()).slice(2)}-${lot += 7}`, expIn, qty, unit, cost });
    }
  }
  for (let ago = 29; ago >= 0; ago -= 1) {
    for (const [name, avg] of Object.entries(DAILY_DEMAND)) {
      if (rand() < 0.25) continue; // not every medicine moves every day
      const qty = Math.max(1, Math.round(avg * (0.5 + rand())));
      const performer = rand() < 0.6 ? users.jdelacruz : users.areyes;
      events.push({ at: daysAgo(ago, randInt(9, 18)), kind: 'out', name, qty, performer });
    }
  }
  // Tramadol is fully dispensed -> out of stock.
  events.push({ at: daysAgo(2, 15), kind: 'out', name: 'Tramadol', qty: 'ALL', performer: users.jdelacruz });
  events.sort((a, b) => a.at - b.at);

  let ins = 0;
  let outs = 0;
  for (const e of events) {
    const med = meds[e.name];
    if (e.kind === 'in') {
      const performer = rand() < 0.5 ? users.jdelacruz : users.areyes;
      const factor = med.unitConversions.find((c) => c.unit === e.unit).factor;
      const r = await stockIn(performer, {
        medicineId: med._id, supplierId: e.supplier._id, lotNumber: e.lotNumber,
        manufacturingDate: new Date(e.at.getTime() - 120 * DAY), expirationDate: daysAhead(e.expIn),
        dateReceived: e.at, quantity: e.qty, unit: e.unit, purchaseCost: e.qty * e.cost, remarks: `DR-${randInt(10000, 99999)}`,
      }, { at: e.at });
      await logActivity({ req: fakeReq('192.168.1.21'), user: performer, action: 'STOCK_IN', module: 'Stock-In', description: `Received ${e.qty} ${e.unit}(s) = ${e.qty * factor} ${med.baseUnit}(s) of ${med.name} ${med.strength}, lot ${r.batch.lotNumber} from ${e.supplier.name} [${r.referenceNo}]`, targetId: r.batch._id, targetModel: 'Batch', timestamp: e.at });
      ins += 1;
    } else {
      let qty = e.qty;
      if (qty === 'ALL') {
        const b = await models.Batch.aggregate([{ $match: { medicine: med._id, status: 'active', expirationDate: { $gte: new Date() } } }, { $group: { _id: null, q: { $sum: '$remainingQuantity' } } }]);
        qty = b[0]?.q || 0;
      }
      if (!qty) continue;
      try {
        const r = await deductStock(e.performer, [{ medicineId: med._id, quantity: qty, unit: med.baseUnit, recipient: rand() < 0.5 ? 'Walk-in customer' : 'Out-patient prescription' }], { at: e.at });
        await logActivity({ req: fakeReq('192.168.1.22'), user: e.performer, action: 'STOCK_OUT', module: 'Stock-Out', description: `Released ${qty} ${med.baseUnit}(s) of ${med.name} ${med.strength} via ${r.requests[0].method} [${r.referenceNo}]`, targetId: med._id, targetModel: 'Medicine', timestamp: e.at });
        outs += 1;
      } catch {
        // Demand exceeded stock on that day: realistic, skip.
      }
    }
  }

  // ---- Logins (sample history) ----
  for (let ago = 14; ago >= 0; ago -= 1) {
    for (const u of [users.admin, users.jdelacruz, users.areyes]) {
      await logActivity({ req: fakeReq('192.168.1.2' + randInt(0, 9)), user: u, action: 'LOGIN_SUCCESS', module: 'Authentication', description: 'Signed in successfully', targetId: u._id, targetModel: 'User', timestamp: daysAgo(ago, 8) });
    }
  }
  await logActivity({ req: fakeReq('192.168.1.40'), userName: 'jdelacruz', user: users.jdelacruz, action: 'LOGIN_FAILED', module: 'Authentication', description: 'Incorrect password (attempt 1 of 5)', status: 'failure', targetId: users.jdelacruz._id, targetModel: 'User', timestamp: daysAgo(3, 8) });
  await logActivity({ req: fakeReq('10.0.0.66'), userName: 'administrator', userRole: 'unknown', action: 'LOGIN_FAILED', module: 'Authentication', description: 'Failed login for unknown account "administrator"', status: 'failure', timestamp: daysAgo(1, 23) });

  // ---- Adjustments & disposal ----
  const batchOf = (name, expired = false) => models.Batch.findOne({ medicine: meds[name]._id, remainingQuantity: { $gt: 0 }, expirationDate: expired ? { $lt: new Date() } : { $gte: new Date() } }).sort({ expirationDate: 1 });
  // Admin disposes an expired Ambroxol batch (auto-approved).
  const ambroxolExpired = await batchOf('Ambroxol', true);
  if (ambroxolExpired) {
    await createAdjustment(users.admin, { batchId: ambroxolExpired._id, direction: 'decrease', quantity: ambroxolExpired.remainingQuantity, unit: 'tablet', reason: 'Expired', explanation: 'Expired stock pulled from shelf for disposal via licensed waste handler' });
  }
  // Staff reports damaged Paracetamol (pending approval).
  const para = await batchOf('Paracetamol');
  await createAdjustment(users.jdelacruz, { batchId: para._id, direction: 'decrease', quantity: 2, unit: 'strip', reason: 'Damaged', explanation: 'Blister packs crushed during shelving' });
  // Staff reports missing Amoxicillin (pending approval).
  const amox = await batchOf('Amoxicillin');
  await createAdjustment(users.areyes, { batchId: amox._id, direction: 'decrease', quantity: 6, unit: 'capsule', reason: 'Lost or Missing', explanation: 'Cycle count shows 6 capsules missing from bin A-3' });
  // Approved counting error (staff request, approved by admin).
  const met = await batchOf('Metformin');
  const r1 = await createAdjustment(users.areyes, { batchId: met._id, direction: 'decrease', quantity: 10, unit: 'tablet', reason: 'Counting Error', explanation: 'Physical count lower than system after monthly inventory' });
  await applyAdjustment(r1.adjustment._id, users.admin, { notes: 'Verified with recount' });
  // Rejected adjustment.
  const cet = await batchOf('Cetirizine');
  const r2 = await createAdjustment(users.jdelacruz, { batchId: cet._id, direction: 'decrease', quantity: 1, unit: 'strip', reason: 'Other', explanation: 'Sample given to medical representative' });
  await rejectAdjustment(r2.adjustment._id, users.admin, 'Free samples must not be taken from saleable stock');

  // ---- Simulated POS checkouts ----
  await processPosDeduction(users.areyes, { requestId: 'SEED-POS-0001', customerName: 'Walk-in', items: [{ medicineId: meds.Paracetamol._id, quantity: 2, unit: 'strip' }, { medicineId: meds.Cetirizine._id, quantity: 1, unit: 'strip' }] });
  await processPosDeduction(users.jdelacruz, { requestId: 'SEED-POS-0002', customerName: 'L. Mendoza', prescriptionRef: 'RX-2026-1182', items: [{ medicineId: meds.Amoxicillin._id, quantity: 21, unit: 'capsule' }] });

  // ---- Alerts ----
  const alerts = await refreshInventoryAlerts();

  const counts = {};
  for (const name of (await db.listCollections().toArray()).map((c) => c.name).sort()) counts[name] = await db.collection(name).countDocuments();
  console.log('\nCollections:', counts);
  console.log(`Stock-in events: ${ins}, stock-out events: ${outs}, alerts: ${alerts.active}`);
  console.log('\nDemo accounts (change these passwords before any real use):');
  for (const a of DEMO_ACCOUNTS) console.log(`  ${a.role.padEnd(6)} ${a.username.padEnd(10)} ${a.password}${a.isActive === false ? '   (deactivated)' : ''}`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Seed failed:', err);
  await mongoose.disconnect();
  process.exit(1);
});
