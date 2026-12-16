import { AuditLog } from '../models/index.js';

/** Append an inventory audit-trail record (inside the caller's transaction when available). */
export async function recordAudit({
  user, action, medicine = null, batch = null, quantityChanged = 0, previousQuantity = null,
  newQuantity = null, reason = '', referenceNo = '', details = null, session = null, timestamp = new Date(),
}) {
  const [doc] = await AuditLog.create([{
    user: user._id,
    userName: user.fullName,
    userRole: user.role,
    action,
    medicine: medicine?._id || medicine || null,
    medicineName: medicine?.name ? `${medicine.name} ${medicine.strength || ''}`.trim() : '',
    batch: batch?._id || batch || null,
    lotNumber: batch?.lotNumber || '',
    quantityChanged, previousQuantity, newQuantity, reason, referenceNo, details,
    timestamp,
  }], { session });
  return doc;
}
