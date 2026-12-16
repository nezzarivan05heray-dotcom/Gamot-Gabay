import mongoose from 'mongoose';
import { env } from './env.js';

let transactionsSupported = false;

mongoose.set('strictQuery', true);

export async function connectDB(uri = env.mongoUri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  // Multi-document transactions need a replica set (or mongos). Detect support once.
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    transactionsSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    transactionsSupported = false;
  }
  return mongoose.connection;
}

export const supportsTransactions = () => transactionsSupported;

export async function disconnectDB() {
  await mongoose.disconnect();
}
