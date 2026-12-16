import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ensureValidId as id } from '../middleware/validId.js';
import * as S from '../validators/schemas.js';
import * as stock from '../controllers/stockController.js';

const ANY = ['admin', 'staff', 'viewer'];
const router = Router();

router.get('/', authorize(...ANY), stock.listAdjustments);
router.post('/', authorize('admin', 'staff'), validate(S.adjustmentSchema), stock.postAdjustment);
router.patch('/:id/approve', id, authorize('admin'), validate(S.reviewSchema), stock.approveAdjustment);
router.patch('/:id/reject', id, authorize('admin'), validate(S.rejectSchema), stock.rejectAdjustmentCtrl);

export default router;
