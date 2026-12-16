export const ROLES = Object.freeze({ ADMIN: 'admin', STAFF: 'staff', VIEWER: 'viewer' });
export const ROLE_LIST = Object.values(ROLES);
export const ROLE_LABELS = { admin: 'Admin / Head Pharmacist', staff: 'Inventory Staff / Clerk', viewer: 'Viewer / Auditor' };

export const UNITS = ['carton', 'box', 'strip', 'pack', 'tablet', 'capsule', 'piece', 'bottle', 'vial', 'ampule', 'sachet', 'tube'];

export const CATEGORIES = [
  'Analgesic', 'Antibiotic', 'Antihypertensive', 'Antidiabetic', 'Antihistamine', 'Antipyretic',
  'Anti-inflammatory', 'Antacid / GI', 'Respiratory', 'Cardiovascular', 'Vitamins & Supplements',
  'Dermatological', 'Antiseptic', 'Other',
];

export const DOSAGE_FORMS = ['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Cream', 'Ointment', 'Drops', 'Inhaler', 'Powder', 'Solution', 'Other'];

export const PRESCRIPTION_CLASSES = ['OTC', 'Rx', 'Rx-Controlled'];

export const TRANSACTION_TYPES = ['STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'DISPOSAL', 'POS_SALE'];

export const ADJUSTMENT_REASONS = ['Damaged', 'Expired', 'Counting Error', 'Lost or Missing', 'Other'];

export const ROTATION_METHODS = ['FEFO', 'FIFO'];

export const AUDIT_ACTIONS = [
  'ADD', 'EDIT', 'ARCHIVE', 'RESTORE', 'STOCK_IN', 'STOCK_OUT', 'DISPOSE',
  'ADJUSTMENT_REQUEST', 'APPROVE_ADJUSTMENT', 'REJECT_ADJUSTMENT', 'POS_DEDUCTION',
];

export const ACTIVITY_MODULES = [
  'Authentication', 'Users', 'Medicines', 'Batches', 'Stock-In', 'Stock-Out', 'Adjustments',
  'Suppliers', 'Settings', 'Notifications', 'Reports', 'Integrations', 'System',
];

export const NOTIFICATION_TYPES = ['LOW_STOCK', 'OUT_OF_STOCK', 'NEAR_EXPIRY', 'EXPIRED', 'SLOW_MOVING', 'PENDING_ADJUSTMENT', 'ADMIN_ACTIVITY'];
