import { Router } from 'express';
import { getMyShop, updateMyShop } from '../controllers/shopController.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { updateShopSchema } from '../validators/shop.validators.js';

const router = Router();

// Everything here needs a logged-in user. No URL contains a shop id: the shop is
// always the logged-in user's own (req.shopId), so there is no way to ask for
// another shop.
router.use(requireAuth);

router.get('/', getMyShop);
router.patch('/', requireRole('owner'), validate(updateShopSchema), updateMyShop);

export default router;
