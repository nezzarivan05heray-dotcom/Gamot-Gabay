import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const required = ['MONGODB_URI', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}. Copy .env.example to .env.`);
  }
}

const isTest = process.env.NODE_ENV === 'test';

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isTest,
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 5000,
  mongoUri: isTest
    ? process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/gamot_gabay_test'
    : process.env.MONGODB_URI,
  clientOrigin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  sessionTimeoutMinutes: Number(process.env.SESSION_TIMEOUT_MINUTES) || 15,
  posApiKey: process.env.POS_API_KEY || '',
  backupDir: process.env.BACKUP_DIR || './backups',
  backupCron: process.env.BACKUP_CRON || '0 2 * * *',
  backupRetentionDays: Number(process.env.BACKUP_RETENTION_DAYS) || 14,
  enableScheduledBackup: process.env.ENABLE_SCHEDULED_BACKUP === 'true' && !isTest,
};
