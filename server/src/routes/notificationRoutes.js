import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  syncNotifications,
} from '../controllers/notificationController.js';

const router = Router();

router.use(requireAuth);
router.get('/', getNotifications);
router.post('/sync', syncNotifications);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', markNotificationRead);

export default router;
