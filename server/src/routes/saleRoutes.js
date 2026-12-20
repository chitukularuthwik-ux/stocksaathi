import { Router } from 'express';
import {
  cancelSale,
  createSale,
  getDailySummary,
  getMonthlySummary,
  getSale,
  listSales,
} from '../controllers/saleController.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { validateQuery } from '../middleware/validateQuery.js';
import { ApiError } from '../utils/ApiError.js';
import {
  createSaleSchema,
  dailySummaryQuerySchema,
  listSalesQuerySchema,
  monthlySummaryQuerySchema,
} from '../validators/sale.validators.js';

const router = Router();

router.use(requireAuth);

router.param('id', (req, res, next, id) => {
  if (!/^[0-9a-fA-F]{24}$/.test(id)) return next(new ApiError(400, 'Invalid sale id'));
  next();
});

// Summary routes must come before "/:id".
router.get('/summary/daily', validateQuery(dailySummaryQuerySchema), getDailySummary);
router.get('/summary/monthly', validateQuery(monthlySummaryQuerySchema), getMonthlySummary);

router.post('/', validate(createSaleSchema), createSale);
router.get('/', validateQuery(listSalesQuerySchema), listSales);
router.get('/:id', getSale);
router.post('/:id/cancel', requireRole('owner'), cancelSale);

export default router;
