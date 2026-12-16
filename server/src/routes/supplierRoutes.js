import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ensureValidId as id } from '../middleware/validId.js';
import * as S from '../validators/schemas.js';
import * as suppliers from '../controllers/supplierController.js';

const ANY = ['admin', 'staff', 'viewer'];
const router = Router();

router.get('/', authorize(...ANY), suppliers.listSuppliers);
router.get('/:id', id, authorize(...ANY), suppliers.getSupplier);
router.post('/', authorize('admin'), validate(S.createSupplierSchema), suppliers.createSupplier);
router.put('/:id', id, authorize('admin'), validate(S.updateSupplierSchema), suppliers.updateSupplier);
router.patch('/:id/archive', id, authorize('admin'), suppliers.setSupplierArchived(true));
router.patch('/:id/restore', id, authorize('admin'), suppliers.setSupplierArchived(false));

export default router;
