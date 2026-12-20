import { Router } from 'express';
import {
  associateProducts,
  createSupplier,
  deleteSupplier,
  dissociateProduct,
  getSupplier,
  listSuppliers,
  restoreSupplier,
  updateSupplier,
} from '../controllers/supplierController.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { validateQuery } from '../middleware/validateQuery.js';
import { ApiError } from '../utils/ApiError.js';
import {
  associateProductsSchema,
  createSupplierSchema,
  listSuppliersQuerySchema,
  updateSupplierSchema,
} from '../validators/supplier.validators.js';

const router = Router();

router.use(requireAuth);

const checkObjectId = (label) => (req, res, next, id) => {
  if (!/^[0-9a-fA-F]{24}$/.test(id)) return next(new ApiError(400, `Invalid ${label} id`));
  next();
};

router.param('id', checkObjectId('supplier'));
router.param('productId', checkObjectId('product'));

router.post('/', validate(createSupplierSchema), createSupplier);
router.get('/', validateQuery(listSuppliersQuerySchema), listSuppliers);
router.get('/:id', getSupplier);
router.patch('/:id', validate(updateSupplierSchema), updateSupplier);
router.delete('/:id', requireRole('owner'), deleteSupplier);
router.post('/:id/restore', requireRole('owner'), restoreSupplier);
router.post('/:id/products', validate(associateProductsSchema), associateProducts);
router.delete('/:id/products/:productId', dissociateProduct);

export default router;
