import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as S from '../validators/schemas.js';
import * as stock from '../controllers/stockController.js';

const ANY = ['admin', 'staff', 'viewer'];
const router = Router();

router.post('/in', authorize('admin', 'staff'), validate(S.stockInSchema), stock.postStockIn);
router.post('/out', authorize('admin', 'staff'), validate(S.stockOutSchema), stock.postStockOut);
router.get('/transactions', authorize(...ANY), stock.listTransactions);

export default router;
