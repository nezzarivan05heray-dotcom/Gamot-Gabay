import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as S from '../validators/schemas.js';
import * as pos from '../controllers/posController.js';

const router = Router();

router.post('/checkout', authorize('admin', 'staff'), validate(S.posSchema), pos.posCheckout);
router.get('/transactions', authorize('admin', 'staff', 'viewer'), pos.listPos);

export default router;
