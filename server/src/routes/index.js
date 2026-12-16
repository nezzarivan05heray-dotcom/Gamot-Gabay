import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { requirePasswordCurrent } from '../middleware/passwordGate.js';
import { getDashboard } from '../controllers/dashboardController.js';
import authRoutes from './authRoutes.js';
import userRoutes from './userRoutes.js';
import medicineRoutes from './medicineRoutes.js';
import batchRoutes from './batchRoutes.js';
import supplierRoutes from './supplierRoutes.js';
import stockRoutes from './stockRoutes.js';
import adjustmentRoutes from './adjustmentRoutes.js';
import posRoutes from './posRoutes.js';
import integrationRoutes from './integrationRoutes.js';
import { activityRouter, auditRouter } from './logRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import settingsRoutes from './settingsRoutes.js';
import reportRoutes from './reportRoutes.js';

const router = Router();

router.get('/health', (_req, res) => res.json({ success: true, service: 'gamot-gabay-api', time: new Date() }));

router.use('/auth', authRoutes);
router.use('/integrations', integrationRoutes);

// Everything below requires a valid session and a non-temporary password.
router.use(authenticate, requirePasswordCurrent);
router.get('/dashboard', authorize('admin', 'staff', 'viewer'), getDashboard);
router.use('/users', userRoutes);
router.use('/medicines', medicineRoutes);
router.use('/batches', batchRoutes);
router.use('/suppliers', supplierRoutes);
router.use('/stock', stockRoutes);
router.use('/adjustments', adjustmentRoutes);
router.use('/pos', posRoutes);
router.use('/activity', activityRouter);
router.use('/audit-logs', auditRouter);
router.use('/notifications', notificationRoutes);
router.use('/settings', settingsRoutes);
router.use('/reports', reportRoutes);

export default router;
