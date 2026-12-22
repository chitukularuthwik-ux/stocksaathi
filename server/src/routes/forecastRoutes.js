import { Router } from 'express';
import {
  generateForecasts,
  getMlHealth,
  listForecasts,
} from '../controllers/forecastController.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';

const router = Router();

router.use(requireAuth);

router.get('/health', getMlHealth);
router.get('/', listForecasts);
router.post('/generate', requireRole('owner'), generateForecasts);

export default router;
