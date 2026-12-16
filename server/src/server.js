import cron from 'node-cron';
import { env } from './config/env.js';
import { connectDB, supportsTransactions } from './config/db.js';
import { createApp } from './app.js';
import { refreshAlertsSafely } from './services/notificationService.js';
import { createBackup, pruneBackups } from './services/backupService.js';
import { getSettings } from './services/settingsService.js';

async function start() {
  await connectDB();
  console.log(`[db] connected to ${env.mongoUri.replace(/\/\/[^@]*@/, '//***@')} | transactions: ${supportsTransactions() ? 'enabled (replica set)' : 'not available (standalone) - using atomic guarded updates'}`);
  await getSettings();

  const app = createApp();
  app.listen(env.port, () => console.log(`[api] Gamot Gabay API listening on http://localhost:${env.port}/api`));

  // Alert engine: run at start-up and every 30 minutes (expiry status changes with the calendar).
  await refreshAlertsSafely();
  cron.schedule('*/30 * * * *', refreshAlertsSafely);

  if (env.enableScheduledBackup) {
    cron.schedule(env.backupCron, async () => {
      try {
        const { path } = await createBackup({ label: 'scheduled-daily' });
        const removed = await pruneBackups();
        console.log(`[backup] daily backup written to ${path}; pruned ${removed.length} old backup(s)`);
      } catch (err) {
        console.error('[backup] scheduled backup failed:', err.message);
      }
    });
    console.log(`[backup] daily backup scheduled (${env.backupCron}) -> ${env.backupDir}`);
  }
}

start().catch((err) => {
  console.error('[fatal] failed to start server:', err);
  process.exit(1);
});
