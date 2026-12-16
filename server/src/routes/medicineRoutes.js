import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ensureValidId as id } from '../middleware/validId.js';
import * as S from '../validators/schemas.js';
import * as meds from '../controllers/medicineController.js';

const ANY = ['admin', 'staff', 'viewer'];
const router = Router();

router.get('/meta', authorize(...ANY), meds.getMeta);
router.get('/', authorize(...ANY), meds.listMedicines);
router.get('/:id', id, authorize(...ANY), meds.getMedicine);
router.get('/:id/recommendation', id, authorize(...ANY), meds.getRecommendation);
router.post('/', authorize('admin'), validate(S.createMedicineSchema), meds.createMedicine);
router.put('/:id', id, authorize('admin'), validate(S.updateMedicineSchema), meds.updateMedicine);
router.patch('/:id/archive', id, authorize('admin'), meds.archiveMedicine);   // soft delete
router.patch('/:id/restore', id, authorize('admin'), meds.restoreMedicine);

export default router;
