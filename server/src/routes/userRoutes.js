import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ensureValidId as id } from '../middleware/validId.js';
import * as S from '../validators/schemas.js';
import * as users from '../controllers/userController.js';

// Admin-controlled account registration: there is no public sign-up route.
const router = Router();
router.use(authorize('admin'));

router.get('/', users.listUsers);
router.post('/', validate(S.createUserSchema), users.createUser);
router.get('/:id', id, users.getUser);
router.put('/:id', id, validate(S.updateUserSchema), users.updateUser);
router.patch('/:id/status', id, validate(S.setStatusSchema), users.setUserStatus);
router.post('/:id/reset-password', id, validate(S.resetPasswordSchema), users.resetPassword);
router.post('/:id/unlock', id, users.unlockUser);

export default router;
