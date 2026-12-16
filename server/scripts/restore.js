/**
 * Restores a backup created by `npm run backup` / the scheduled job.
 *   npm run restore -- backups/gamot_gabay_2026-12-16_020000 --yes
 * The --yes flag is required because existing collections are replaced.
 */
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { restoreBackup } from '../src/services/backupService.js';

const args = process.argv.slice(2);
const folder = args.find((a) => !a.startsWith('--'));
if (!folder) {
  console.error('Usage: npm run restore -- <backup-folder> --yes');
  process.exit(1);
}
if (!args.includes('--yes')) {
  console.error('Restoring REPLACES the current data. Re-run with --yes to confirm.');
  process.exit(1);
}
await connectDB();
const { manifest, restored } = await restoreBackup(folder);
console.log(`Restored backup from ${manifest.createdAt} into ${mongoose.connection.db.databaseName}:`);
console.table(restored);
await mongoose.disconnect();
