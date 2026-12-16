import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ensureValidId as id } from '../middleware/validId.js';
import * as S from '../validators/schemas.js';
import * as batches from '../controllers/batchController.js';

const ANY = ['admin', 'staff', 'viewer'];
const router = Router();

router.get('/', authorize(...ANY), batches.listBatches);
router.get('/:id', id, authorize(...ANY), batches.getBatch);
// Batches are created by Stock-In; quantities only change through transactions.
router.put('/:id', id, authorize('admin'), validate(S.updateBatchSchema), batches.updateBatch);

export default router;
