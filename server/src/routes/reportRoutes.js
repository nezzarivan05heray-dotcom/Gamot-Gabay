import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import * as reports from '../controllers/reportController.js';

// Per-report role checks are applied inside the controller.
const router = Router();
router.get('/', authorize('admin', 'staff', 'viewer'), reports.listReports);
router.get('/:type', authorize('admin', 'staff', 'viewer'), reports.runReport);

export default router;
