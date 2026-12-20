import mongoose from 'mongoose';
import Batch from '../models/Batch.js';
import Product from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isExpired, todayInIndia } from '../utils/dates.js';
import { roundQty } from '../utils/numbers.js';
import { recalculateStock } from '../utils/stock.js';

// Sugar, sugar and SUGAR are the same name, category or SKU for matching purposes.
const COLLATION = { locale: 'en', strength: 2 };

// The only fields a PATCH may change. Anything else is ignored, even if it somehow
// got past validation (shopId, stockQuantity, isActive and supplierId are not here).
const UPDATE_FIELDS = ['name', 'sku', 'barcode', 'category', 'unit', 'sellingPrice', 'costPrice', 'reorderLevel', 'trackExpiry'];

// "Purchase price" in the API is called costPrice, the same as in the database.
// (The batch below keeps its own costPrice: what that delivery actually cost.)

// A product, always looked up together with the logged-in user's shop. A product
// that belongs to another shop is simply "not found", so its existence is not revealed.
const ownProduct = (req) => ({ _id: req.params.id, shopId: req.shopId });

const toObjectId = (value) => new mongoose.Types.ObjectId(String(value));

// Turns the text a user typed into a safe regular expression, so "a.b" or "(" are
// searched for literally instead of being treated as patterns.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Copies the allowed fields from the request onto a product.
// undefined: not sent, keep the old value. null: clear it. Anything else: the new value.
const applyChanges = (doc, source, fields) => {
  for (const field of fields) {
    const value = source?.[field];
    if (value === undefined) continue;
    doc.set(field, value === null ? undefined : value);
  }
};

// Which fields a "duplicate key" error is about. MongoDB names them in keyPattern;
// if that is missing, they are read from the index name (such as shopId_1_sku_1).
// The error text is not searched, because it also holds the value, and a product
// can be called "Barcode Scanner".
const duplicatedFields = (error) => {
  const keys = Object.keys(error.keyPattern ?? {});
  if (keys.length > 0) return keys;
  return (/index:\s+(\S+)/.exec(error.message ?? '')?.[1] ?? '').split('_');
};

// If a save broke one of the "unique within a shop" rules, answer with a plain
// message that names the field. Any other error is passed on unchanged.
const explainDuplicate = async (error, shopId, name) => {
  if (error?.code !== 11000) throw error;

  const fields = duplicatedFields(error);
  const duplicate = (field, message) => new ApiError(409, message, [{ field, message }]);

  if (fields.includes('sku')) throw duplicate('sku', 'A product with this SKU already exists');
  if (fields.includes('barcode')) throw duplicate('barcode', 'A product with this barcode already exists');

  // Same name. If the other product was removed (archived), say how to get it back.
  const existing = name
    ? await Product.findOne({ shopId, name }).collation(COLLATION).select('isActive')
    : null;
  const message = existing && !existing.isActive
    ? 'A product with this name already exists but is archived. Restore it instead of adding it again.'
    : 'A product with this name already exists';
  throw duplicate('name', message);
};

// The batches that still have stock, with the totals. Batches are the truth about
// stock: availableQuantity is worked out from them, not read from a saved number.
// expiredQuantity is the part of it whose expiry date has already passed.
const loadInventory = async (shopId, productId) => {
  const match = { shopId: toObjectId(shopId), productId: toObjectId(productId), quantityRemaining: { $gt: 0 } };
  const today = todayInIndia();
  const total = (extra = {}) => [
    { $match: { ...match, ...extra } },
    { $group: { _id: null, total: { $sum: '$quantityRemaining' }, count: { $sum: 1 } } },
  ];

  const [batches, totals, expired] = await Promise.all([
    Batch.find(match).sort({ receivedAt: 1, _id: 1 }).limit(100),
    Batch.aggregate(total()),
    Batch.aggregate(total({ expiryDate: { $lt: new Date(today + 'T00:00:00.000Z') } })),
  ]);

  // Soonest expiry first, so the stock to sell first is at the top. No expiry goes last.
  const ordered = [...batches].sort((a, b) => {
    if (a.expiryDate && b.expiryDate) return a.expiryDate - b.expiryDate || a.receivedAt - b.receivedAt;
    if (a.expiryDate) return -1;
    if (b.expiryDate) return 1;
    return a.receivedAt - b.receivedAt;
  });

  return {
    availableQuantity: roundQty(totals[0]?.total ?? 0),
    expiredQuantity: roundQty(expired[0]?.total ?? 0),
    batchCount: totals[0]?.count ?? 0,
    batches: ordered.map((batch) => batchView(batch, today)),
  };
};

const batchView = (batch, today = todayInIndia()) => ({
  id: batch._id,
  batchNumber: batch.batchNumber ?? null,
  quantityReceived: batch.quantityReceived,
  quantityRemaining: batch.quantityRemaining,
  costPrice: batch.costPrice,
  expiryDate: batch.expiryDate ?? null,
  isExpired: isExpired(batch.expiryDate, today),
  receivedAt: batch.receivedAt,
});

// POST /api/products
// Adds a product to the logged-in user's shop. If openingStock is sent, the stock
// the shop already has becomes the first batch, saved in the same step.
export const createProduct = asyncHandler(async (req, res) => {
  const { openingStock, ...fields } = req.body;

  let productId;
  try {
    productId = await mongoose.connection.transaction(async (session) => {
      // shopId comes from the login. A shopId in the request body was already removed.
      const [product] = await Product.create([{ ...fields, shopId: req.shopId }], { session });

      if (openingStock) {
        await Batch.create(
          [
            {
              shopId: req.shopId,
              productId: product._id,
              batchNumber: openingStock.batchNumber,
              quantityReceived: openingStock.quantity,
              quantityRemaining: openingStock.quantity,
              costPrice: openingStock.costPrice ?? product.costPrice,
              expiryDate: openingStock.expiryDate,
            },
          ],
          { session }
        );
        await recalculateStock(req.shopId, product._id, session);
      }
      return product._id;
    });
  } catch (error) {
    await explainDuplicate(error, req.shopId, fields.name);
  }

  const product = await Product.findOne({ _id: productId, shopId: req.shopId });
  res.status(201).json({ product, inventory: await loadInventory(req.shopId, productId) });
});

// GET /api/products
// The shop's products, one page at a time. Optional query string:
//   page, limit    paging (defaults 1 and 20, at most 100 per page)
//   search         part of the name, SKU or barcode
//   category       one category (capital letters do not matter)
//   lowStock=true  only products at or below their reorder level
//   status         active (default), archived or all
//   sort           name, -name, sellingPrice, -sellingPrice, stockQuantity, -stockQuantity, createdAt, -createdAt
export const listProducts = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, search, category, lowStock, status = 'active', sort = 'name' } = req.validatedQuery;

  const filter = { shopId: req.shopId };
  if (status === 'active') filter.isActive = true;
  if (status === 'archived') filter.isActive = false;
  if (category) filter.category = category;
  if (lowStock) filter.$expr = { $lte: ['$stockQuantity', '$reorderLevel'] };
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: pattern }, { sku: pattern }, { barcode: pattern }];
  }

  const direction = sort.startsWith('-') ? -1 : 1;
  const sortBy = { [sort.replace('-', '')]: direction, _id: 1 }; // _id keeps the order stable between pages

  const [products, totalItems] = await Promise.all([
    Product.find(filter)
      .collation(COLLATION)
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit),
    Product.countDocuments(filter).collation(COLLATION),
  ]);

  const totalPages = Math.ceil(totalItems / limit);
  res.json({
    products,
    pagination: { page, limit, totalItems, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
  });
});

// GET /api/products/categories
// The categories this shop uses, for a filter drop-down.
export const listCategories = asyncHandler(async (req, res) => {
  const categories = await Product.distinct('category', { shopId: req.shopId, isActive: true }).collation(COLLATION);
  categories.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
  res.json({ categories });
});

// GET /api/products/:id
// One product with its available stock and the batches that still have stock.
export const getProduct = asyncHandler(async (req, res) => {
  const product = await Product.findOne(ownProduct(req));
  if (!product) throw new ApiError(404, 'Product not found');

  res.json({ product, inventory: await loadInventory(req.shopId, product._id) });
});

// PATCH /api/products/:id
// Changes a product's details, prices or reorder level. Send only what changes.
export const updateProduct = asyncHandler(async (req, res) => {
  let productId;
  try {
    productId = await mongoose.connection.transaction(async (session) => {
      const product = await Product.findOne(ownProduct(req)).session(session);
      if (!product) throw new ApiError(404, 'Product not found');

      // Stock is counted in the unit it was received in, so the unit is locked
      // once any stock has been received.
      if (req.body.unit !== undefined && req.body.unit !== product.unit) {
        const hasBatches = await Batch.exists({ shopId: req.shopId, productId: product._id }).session(session);
        if (hasBatches) {
          throw new ApiError(409, 'The unit cannot be changed because stock has already been received in ' + product.unit, [
            { field: 'unit', message: 'Cannot be changed after stock has been received' },
          ]);
        }
      }

      applyChanges(product, req.body, UPDATE_FIELDS);
      // save() runs the model's own validation again before writing.
      if (product.isModified()) await product.save({ session });
      return product._id;
    });
  } catch (error) {
    await explainDuplicate(error, req.shopId, req.body.name);
  }

  const product = await Product.findOne({ _id: productId, shopId: req.shopId });
  res.json({ product });
});

// DELETE /api/products/:id (owner only)
// - stock still on the shelf: refused
// - never had stock: deleted for good
// - has stock history: archived (hidden from the list, history kept for reports)
export const deleteProduct = asyncHandler(async (req, res) => {
  const outcome = await mongoose.connection.transaction(async (session) => {
    const product = await Product.findOne(ownProduct(req)).session(session);
    if (!product) throw new ApiError(404, 'Product not found');

    const hasStock = await Batch.exists({
      shopId: req.shopId,
      productId: product._id,
      quantityRemaining: { $gt: 0 },
    }).session(session);
    if (hasStock) {
      throw new ApiError(409, 'This product still has stock, so it cannot be deleted. Sell or write off the remaining stock first.');
    }

    // Every sale takes its stock from a batch, so batch history also covers past sales.
    const hasHistory = await Batch.exists({ shopId: req.shopId, productId: product._id }).session(session);
    if (!hasHistory) {
      await Product.deleteOne({ _id: product._id, shopId: req.shopId }, { session });
      return { deleted: true, archived: false };
    }

    if (product.isActive) {
      product.isActive = false;
      await product.save({ session });
    }
    return { deleted: false, archived: true };
  });

  res.json({
    message: outcome.deleted
      ? 'Product deleted'
      : 'Product archived. It is hidden from your product list but its stock history is kept.',
    ...outcome,
  });
});

// POST /api/products/:id/restore (owner only)
// Brings an archived product back.
export const restoreProduct = asyncHandler(async (req, res) => {
  const product = await Product.findOne(ownProduct(req));
  if (!product) throw new ApiError(404, 'Product not found');

  if (!product.isActive) {
    product.isActive = true;
    await product.save();
  }
  res.json({ product });
});

// POST /api/products/:id/batches
// Receives stock: adds a batch and updates the product's available quantity.
export const addBatch = asyncHandler(async (req, res) => {
  const { quantity, costPrice, expiryDate, batchNumber, receivedAt } = req.body;

  const { batch, productId } = await mongoose.connection.transaction(async (session) => {
    const product = await Product.findOne(ownProduct(req)).session(session);
    if (!product) throw new ApiError(404, 'Product not found');
    if (!product.isActive) throw new ApiError(409, 'This product is archived. Restore it before receiving stock.');
    if (product.trackExpiry && !expiryDate) {
      throw new ApiError(400, 'Validation failed', [
        { field: 'expiryDate', message: 'Expiry date is required for this product' },
      ]);
    }

    const [batch] = await Batch.create(
      [
        {
          shopId: req.shopId,
          productId: product._id,
          batchNumber,
          quantityReceived: quantity,
          quantityRemaining: quantity,
          costPrice: costPrice ?? product.costPrice, // the product's purchase price unless this delivery cost differently
          expiryDate,
          receivedAt,
        },
      ],
      { session }
    );
    await recalculateStock(req.shopId, product._id, session);
    return { batch, productId: product._id };
  });

  const product = await Product.findOne({ _id: productId, shopId: req.shopId });
  res.status(201).json({ batch: batchView(batch), product });
});
