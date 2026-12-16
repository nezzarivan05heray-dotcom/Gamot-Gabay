import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { EJSON } from 'bson';
import { env } from '../config/env.js';

/**
 * Exports every collection to Extended JSON (types such as ObjectId and Date are preserved).
 * Layout: <BACKUP_DIR>/gamot_gabay_YYYY-MM-DD_HHmmss/<collection>.json + manifest.json
 * Works without the MongoDB Database Tools; if mongodump is installed it can be used instead.
 */
export async function createBackup({ dir = env.backupDir, label = 'auto' } = {}) {
  const db = mongoose.connection.db;
  const stamp = new Date().toISOString().replace(/[:T]/g, '').replace(/\..+/, '').replace(/^(\d{8})(\d{6})$/, '$1_$2');
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const name = `${db.databaseName}_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const target = path.resolve(dir, name);
  await fs.mkdir(target, { recursive: true });

  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  const manifest = { database: db.databaseName, createdAt: d.toISOString(), label, stamp, format: 'EJSON-canonical', collections: {} };
  for (const { name: coll } of collections) {
    if (coll.startsWith('system.')) continue;
    const docs = await db.collection(coll).find({}).toArray();
    const indexes = await db.collection(coll).indexes();
    await fs.writeFile(path.join(target, `${coll}.json`), EJSON.stringify(docs, { relaxed: false }));
    await fs.writeFile(path.join(target, `${coll}.indexes.json`), JSON.stringify(indexes, null, 2));
    manifest.collections[coll] = docs.length;
  }
  await fs.writeFile(path.join(target, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return { path: target, manifest };
}

/** Deletes backup folders older than the retention period. */
export async function pruneBackups({ dir = env.backupDir, days = env.backupRetentionDays } = {}) {
  const root = path.resolve(dir);
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  const limit = Date.now() - days * 86400000;
  const removed = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const manifestPath = path.join(root, e.name, 'manifest.json');
    const manifest = await fs.readFile(manifestPath, 'utf8').then(JSON.parse).catch(() => null);
    if (manifest && new Date(manifest.createdAt).getTime() < limit) {
      await fs.rm(path.join(root, e.name), { recursive: true, force: true });
      removed.push(e.name);
    }
  }
  return removed;
}

/** Restores a backup folder. Existing collections are replaced. */
export async function restoreBackup(folder, { drop = true } = {}) {
  const db = mongoose.connection.db;
  const target = path.resolve(folder);
  const manifest = JSON.parse(await fs.readFile(path.join(target, 'manifest.json'), 'utf8'));
  const restored = {};
  for (const coll of Object.keys(manifest.collections)) {
    const docs = EJSON.parse(await fs.readFile(path.join(target, `${coll}.json`), 'utf8'), { relaxed: false });
    if (drop) await db.collection(coll).drop().catch(() => {});
    if (docs.length) await db.collection(coll).insertMany(docs, { ordered: false });
    const idxFile = path.join(target, `${coll}.indexes.json`);
    const indexes = await fs.readFile(idxFile, 'utf8').then(JSON.parse).catch(() => []);
    for (const idx of indexes) {
      if (idx.name === '_id_') continue;
      const { key, name, ...rest } = idx;
      const opts = Object.fromEntries(Object.entries(rest).filter(([k]) => !['v', 'ns'].includes(k)));
      await db.collection(coll).createIndex(key, { name, ...opts }).catch((e) => console.warn(`  index ${coll}.${name}: ${e.message}`));
    }
    restored[coll] = docs.length;
  }
  return { manifest, restored };
}
