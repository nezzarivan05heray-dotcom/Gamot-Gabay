import { Router } from 'express';
import { integrationAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as S from '../validators/schemas.js';
import * as pos from '../controllers/posController.js';

// External POS / EHR systems authenticate with the X-Integration-Key header.
const router = Router();
router.post('/inventory/deduct', integrationAuth, validate(S.posSchema), pos.integrationDeduct);

export default router;
