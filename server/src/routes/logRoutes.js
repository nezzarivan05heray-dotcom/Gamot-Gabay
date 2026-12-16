import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { ensureValidId as id } from '../middleware/validId.js';
import * as logs from '../controllers/logController.js';

// Read-only by design: no create/update/delete endpoints exist for logs.
const ANY = ['admin', 'staff', 'viewer'];
export const activityRouter = Router();
activityRouter.get('/', authorize(...ANY), logs.listActivity);
activityRouter.get('/user/:userId', authorize(...ANY), logs.userActivity);
activityRouter.get('/:id', id, authorize(...ANY), logs.getActivity);

export const auditRouter = Router();
auditRouter.get('/', authorize('admin', 'viewer'), logs.listAudit);
auditRouter.get('/:id', id, authorize('admin', 'viewer'), logs.getAudit);
