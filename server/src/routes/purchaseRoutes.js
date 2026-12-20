import { Router } from 'express';
import {
  cancelPurchase,
  createPurchase,
  getPurchase,
  listPurchases,
} from '../controllers/purchaseController.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { validateQuery } from '../middleware/validateQuery.js';
import { ApiError } from '../utils/ApiError.js';
import {
  createPurchaseSchema,
  listPurchasesQuerySchema,
} from '../validators/purchase.validators.js';

const router = Router();

router.use(requireAuth);

router.param('id', (req, res, next, id) => {
  if (!/^[0-9a-fA-F]{24}$/.test(id)) return next(new ApiError(400, 'Invalid purchase id'));
  next();
});

router.post('/', validate(createPurchaseSchema), createPurchase);
router.get('/', validateQuery(listPurchasesQuerySchema), listPurchases);
router.get('/:id', getPurchase);
router.post('/:id/cancel', requireRole('owner'), cancelPurchase);

export default router;
