import mongoose from 'mongoose';
import Product from '../models/Product.js';
import Purchase from '../models/Purchase.js';
import Supplier from '../models/Supplier.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const SUPPLIER_FIELDS = ['name', 'phone', 'email', 'leadTimeDays', 'notes'];
const ADDRESS_FIELDS = ['line', 'city', 'state', 'pincode'];
const PRODUCT_SUMMARY = 'name sku category unit sellingPrice costPrice stockQuantity isActive';

const ownSupplier = (req) => ({ _id: req.params.id, shopId: req.shopId });
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const applyChanges = (doc, source, fields, prefix = '') => {
  for (const field of fields) {
    const value = source?.[field];
    if (value === undefined) continue;
    doc.set(prefix + field, value === null ? undefined : value);
  }
};

const explainDuplicate = async (error, shopId, name) => {
  if (error?.code !== 11000) throw error;
  const existing = name ? await Supplier.findOne({ shopId, name }).select('isActive') : null;
  const message =
    existing && !existing.isActive
      ? 'A supplier with this name already exists but is archived. Restore it instead of adding it again.'
      : 'A supplier with this name already exists';
  throw new ApiError(409, message, [{ field: 'name', message }]);
};

const loadProducts = (shopId, supplierId) =>
  Product.find({ shopId, supplierId, isActive: true }).select(PRODUCT_SUMMARY).sort({ name: 1 });

// POST /api/suppliers
export const createSupplier = asyncHandler(async (req, res) => {
  const { productIds, ...fields } = req.body;
  const uniqueProductIds = productIds ? [...new Set(productIds)] : [];

  let supplierId;
  try {
    supplierId = await mongoose.connection.transaction(async (session) => {
      if (uniqueProductIds.length > 0) {
        const count = await Product.countDocuments({
          _id: { $in: uniqueProductIds },
          shopId: req.shopId,
          isActive: true,
        }).session(session);
        if (count !== uniqueProductIds.length) {
          throw new ApiError(404, 'One or more products were not found in your shop');
        }
      }

      const [supplier] = await Supplier.create([{ ...fields, shopId: req.shopId }], { session });

      if (uniqueProductIds.length > 0) {
        await Product.updateMany(
          { _id: { $in: uniqueProductIds }, shopId: req.shopId },
          { $set: { supplierId: supplier._id } },
          { session }
        );
      }
      return supplier._id;
    });
  } catch (error) {
    await explainDuplicate(error, req.shopId, fields.name);
  }

  const [supplier, products] = await Promise.all([
    Supplier.findOne({ _id: supplierId, shopId: req.shopId }),
    loadProducts(req.shopId, supplierId),
  ]);
  res.status(201).json({ supplier, products });
});

// GET /api/suppliers
export const listSuppliers = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, search, status = 'active', sort = 'name' } = req.validatedQuery;

  const filter = { shopId: req.shopId };
  if (status === 'active') filter.isActive = true;
  if (status === 'archived') filter.isActive = false;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: pattern }, { phone: pattern }, { email: pattern }, { 'address.city': pattern }];
  }

  const direction = sort.startsWith('-') ? -1 : 1;
  const sortBy = { [sort.replace('-', '')]: direction, _id: 1 };

  const [suppliers, totalItems] = await Promise.all([
    Supplier.find(filter)
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit),
    Supplier.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(totalItems / limit);
  res.json({
    suppliers,
    pagination: { page, limit, totalItems, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
  });
});

// GET /api/suppliers/:id
export const getSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findOne(ownSupplier(req));
  if (!supplier) throw new ApiError(404, 'Supplier not found');

  const products = await loadProducts(req.shopId, supplier._id);
  res.json({ supplier, products });
});

// PATCH /api/suppliers/:id
export const updateSupplier = asyncHandler(async (req, res) => {
  let supplier;
  try {
    supplier = await Supplier.findOne(ownSupplier(req));
    if (!supplier) throw new ApiError(404, 'Supplier not found');

    applyChanges(supplier, req.body, SUPPLIER_FIELDS);
    applyChanges(supplier, req.body.address, ADDRESS_FIELDS, 'address.');

    if (supplier.isModified()) await supplier.save();
  } catch (error) {
    await explainDuplicate(error, req.shopId, req.body.name);
  }

  res.json({ supplier });
});

// DELETE /api/suppliers/:id (owner only)
export const deleteSupplier = asyncHandler(async (req, res) => {
  const outcome = await mongoose.connection.transaction(async (session) => {
    const supplier = await Supplier.findOne(ownSupplier(req)).session(session);
    if (!supplier) throw new ApiError(404, 'Supplier not found');

    await Product.updateMany(
      { shopId: req.shopId, supplierId: supplier._id },
      { $unset: { supplierId: '' } },
      { session }
    );

    const hasPurchases = await Purchase.exists({ shopId: req.shopId, supplierId: supplier._id }).session(session);
    if (!hasPurchases) {
      await Supplier.deleteOne({ _id: supplier._id, shopId: req.shopId }, { session });
      return { deleted: true, archived: false };
    }

    if (supplier.isActive) {
      supplier.isActive = false;
      await supplier.save({ session });
    }
    return { deleted: false, archived: true };
  });

  res.json({
    message: outcome.deleted
      ? 'Supplier deleted'
      : 'Supplier archived. It is hidden from your supplier list but its purchase history is kept.',
    ...outcome,
  });
});

// POST /api/suppliers/:id/restore (owner only)
export const restoreSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findOne(ownSupplier(req));
  if (!supplier) throw new ApiError(404, 'Supplier not found');

  if (!supplier.isActive) {
    supplier.isActive = true;
    await supplier.save();
  }
  res.json({ supplier });
});

// POST /api/suppliers/:id/products
export const associateProducts = asyncHandler(async (req, res) => {
  const uniqueIds = [...new Set(req.body.productIds)];

  const supplier = await Supplier.findOne(ownSupplier(req));
  if (!supplier) throw new ApiError(404, 'Supplier not found');
  if (!supplier.isActive) throw new ApiError(409, 'This supplier is archived. Restore it before associating products.');

  const count = await Product.countDocuments({
    _id: { $in: uniqueIds },
    shopId: req.shopId,
    isActive: true,
  });
  if (count !== uniqueIds.length) {
    throw new ApiError(404, 'One or more products were not found in your shop');
  }

  await Product.updateMany(
    { _id: { $in: uniqueIds }, shopId: req.shopId },
    { $set: { supplierId: supplier._id } }
  );

  const products = await loadProducts(req.shopId, supplier._id);
  res.json({ supplier, products });
});

// DELETE /api/suppliers/:id/products/:productId
export const dissociateProduct = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findOne(ownSupplier(req));
  if (!supplier) throw new ApiError(404, 'Supplier not found');

  const product = await Product.findOneAndUpdate(
    { _id: req.params.productId, shopId: req.shopId, supplierId: supplier._id },
    { $unset: { supplierId: '' } },
    { returnDocument: 'after' }
  );
  if (!product) throw new ApiError(404, 'Product is not associated with this supplier');

  res.json({ message: 'Product removed from supplier', productId: product._id });
});
