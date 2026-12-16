import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginLimiter } from '../middleware/rateLimiters.js';
import * as S from '../validators/schemas.js';
import * as auth from '../controllers/authController.js';

const router = Router();

router.post('/login', loginLimiter, validate(S.loginSchema), auth.login);
router.use(authenticate);
router.post('/logout', auth.logout);
router.get('/me', auth.me);
router.post('/ping', auth.ping);
router.put('/password', validate(S.changePasswordSchema), auth.changePassword);
router.put('/profile', validate(S.updateProfileSchema), auth.updateProfile);

export default router;
