/**
 * Creates a backup of the Gamot Gabay database.
 *   npm run backup                 -> ./backups/gamot_gabay_YYYY-MM-DD_HHmmss/
 *   npm run backup -- --dir D:\GG   -> custom location
 * Uses mongodump when it is installed (BSON archive); otherwise exports Extended JSON with Node.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { createBackup, pruneBackups } from '../src/services/backupService.js';

const args = process.argv.slice(2);
const dirArg = args.indexOf('--dir');
const dir = dirArg >= 0 ? args[dirArg + 1] : env.backupDir;

const hasMongodump = spawnSync('mongodump', ['--version'], { stdio: 'ignore' }).status === 0;

if (hasMongodump && !args.includes('--json')) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const name = `gamot_gabay_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.archive.gz`;
  fs.mkdirSync(path.resolve(dir), { recursive: true });
  const out = path.resolve(dir, name);
  const r = spawnSync('mongodump', [`--uri=${env.mongoUri}`, `--archive=${out}`, '--gzip'], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
  console.log(`Backup written (mongodump): ${out}`);
} else {
  await connectDB();
  const { path: target, manifest } = await createBackup({ dir, label: 'manual' });
  const removed = await pruneBackups({ dir });
  console.log(`Backup written: ${target}`);
  console.table(manifest.collections);
  if (removed.length) console.log(`Pruned backups older than ${env.backupRetentionDays} days: ${removed.join(', ')}`);
  await mongoose.disconnect();
}
