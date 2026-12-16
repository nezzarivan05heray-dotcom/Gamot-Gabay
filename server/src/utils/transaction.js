import mongoose from 'mongoose';
import { supportsTransactions } from '../config/db.js';

/**
 * Runs `fn(session)` inside a MongoDB transaction when the deployment supports it
 * (replica set). On a standalone server `fn(null)` runs directly; services still use
 * atomic conditional updates ($inc with $gte guards) so stock can never go negative.
 */
export async function withTransaction(fn) {
  if (!supportsTransactions()) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
