import { Router } from 'express';
import {
  generateForecasts,
  getMlHealth,
  getProductForecast,
  getShopForecast,
  listForecasts,
} from '../controllers/forecastController.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { syncLimiter } from '../middleware/rateLimiter.js';

const router = Router();
router.use(requireAuth);
router.get('/health', getMlHealth);
router.get('/', listForecasts);
router.post('/generate', requireRole('owner'), syncLimiter, generateForecasts);

export const forecastApiRouter = Router();
forecastApiRouter.use(requireAuth);
forecastApiRouter.get('/', getShopForecast);
forecastApiRouter.get('/:productId', getProductForecast);

export default router;
