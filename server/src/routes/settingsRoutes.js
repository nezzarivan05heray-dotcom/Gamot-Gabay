import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as S from '../validators/schemas.js';
import * as settings from '../controllers/settingsController.js';

const router = Router();
router.get('/', authorize('admin', 'staff', 'viewer'), settings.getSettingsCtrl);
router.put('/', authorize('admin'), validate(S.settingsSchema), settings.updateSettings);

export default router;
