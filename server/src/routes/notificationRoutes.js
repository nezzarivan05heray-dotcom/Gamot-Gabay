import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { ensureValidId as id } from '../middleware/validId.js';
import * as notes from '../controllers/notificationController.js';

const ANY = ['admin', 'staff', 'viewer'];
const router = Router();

router.get('/', authorize(...ANY), notes.listNotifications);
router.get('/unread-count', authorize(...ANY), notes.unreadCount);
router.patch('/read-all', authorize(...ANY), notes.readAll);
router.post('/refresh', authorize('admin'), notes.refreshNow);
router.patch('/:id/read', id, authorize(...ANY), notes.setRead(true));
router.patch('/:id/unread', id, authorize(...ANY), notes.setRead(false));

export default router;
