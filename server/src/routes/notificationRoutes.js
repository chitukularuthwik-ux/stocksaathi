import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import { syncLimiter } from '../middleware/rateLimiter.js';
import { validateQuery } from '../middleware/validateQuery.js';
import { listNotificationsQuerySchema } from '../validators/notification.validators.js';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  syncNotifications,
} from '../controllers/notificationController.js';

const router = Router();

router.use(requireAuth);
router.get('/', validateQuery(listNotificationsQuerySchema), getNotifications);
router.post('/sync', syncLimiter, syncNotifications);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', markNotificationRead);

export default router;
