import { Router } from 'express';
import {
  addBatch,
  createProduct,
  deleteProduct,
  getProduct,
  listCategories,
  listProducts,
  restoreProduct,
  updateProduct,
} from '../controllers/productController.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { validateQuery } from '../middleware/validateQuery.js';
import { ApiError } from '../utils/ApiError.js';
import {
  createBatchSchema,
  createProductSchema,
  listProductsQuerySchema,
  updateProductSchema,
} from '../validators/product.validators.js';

const router = Router();

// Everything here needs a logged-in user. No URL contains a shop id: the shop is
// always the logged-in user's own (req.shopId), so there is no way to ask for
// another shop's products.
router.use(requireAuth);

// A product id in the URL must look like an id before any route runs.
router.param('id', (req, res, next, id) => {
  if (!/^[0-9a-fA-F]{24}$/.test(id)) return next(new ApiError(400, 'Invalid product id'));
  next();
});

// "/categories" must come before "/:id", or it would be read as a product id.
router.get('/categories', listCategories);

router.post('/', validate(createProductSchema), createProduct);
router.get('/', validateQuery(listProductsQuerySchema), listProducts);
router.get('/:id', getProduct);
router.patch('/:id', validate(updateProductSchema), updateProduct);
router.delete('/:id', requireRole('owner'), deleteProduct);
router.post('/:id/restore', requireRole('owner'), restoreProduct);
router.post('/:id/batches', validate(createBatchSchema), addBatch);

export default router;
