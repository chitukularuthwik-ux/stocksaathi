import mongoose from 'mongoose';
import Batch from '../models/Batch.js';
import Product from '../models/Product.js';
import Purchase from '../models/Purchase.js';
import Supplier from '../models/Supplier.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { recalculateStock } from '../utils/stock.js';

const WHOLE_UNITS = new Set(['pcs', 'pack', 'dozen', 'box']);
const istDayStart = (dateStr) => new Date(`${dateStr}T00:00:00.000+05:30`);
const istDayEnd = (dateStr) => new Date(`${dateStr}T23:59:59.999+05:30`);

// POST /api/purchases
export const createPurchase = asyncHandler(async (req, res) => {
  const { supplierId, invoiceNumber, purchaseDate, items, notes } = req.body;

  let created;
  try {
    created = await mongoose.connection.transaction(async (session) => {
      const supplier = await Supplier.findOne({
        _id: supplierId,
        shopId: req.shopId,
        isActive: true,
      }).session(session);
      if (!supplier) throw new ApiError(404, 'Supplier not found in your shop');

      const uniqueProductIds = [...new Set(items.map((i) => i.productId))];
      const products = await Product.find({
        _id: { $in: uniqueProductIds },
        shopId: req.shopId,
        isActive: true,
      }).session(session);

      if (products.length !== uniqueProductIds.length) {
        throw new ApiError(404, 'One or more products were not found in your shop');
      }

      const productMap = new Map(products.map((p) => [String(p._id), p]));

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const product = productMap.get(String(item.productId));

        if (WHOLE_UNITS.has(product.unit) && !Number.isInteger(item.quantity)) {
          throw new ApiError(400, 'Validation failed', [
            { field: `items.${i}.quantity`, message: `${product.name} is counted in ${product.unit} and requires a whole number quantity` },
          ]);
        }
        if (product.trackExpiry && !item.expiryDate) {
          throw new ApiError(400, 'Validation failed', [
            { field: `items.${i}.expiryDate`, message: `Expiry date is required for ${product.name}` },
          ]);
        }
      }

      const [purchase] = await Purchase.create(
        [
          {
            shopId: req.shopId,
            supplierId: supplier._id,
            invoiceNumber,
            ...(purchaseDate && { purchaseDate }),
            items,
            notes,
            createdBy: req.user._id,
          },
        ],
        { session }
      );

      const batchDocs = items.map((item) => ({
        shopId: req.shopId,
        productId: item.productId,
        purchaseId: purchase._id,
        batchNumber: item.batchNumber,
        quantityReceived: item.quantity,
        quantityRemaining: item.quantity,
        costPrice: item.costPrice,
        expiryDate: item.expiryDate,
        receivedAt: purchase.purchaseDate,
      }));

      const batches = await Batch.create(batchDocs, { session, ordered: true });

      // Update each product's usual costPrice and recalculate stock from batches.
      const latestCostByProduct = new Map();
      for (const item of items) latestCostByProduct.set(String(item.productId), item.costPrice);

      for (const [productId, latestCost] of latestCostByProduct.entries()) {
        await Product.updateOne(
          { _id: productId, shopId: req.shopId },
          { $set: { costPrice: latestCost } },
          { session }
        );
        await recalculateStock(req.shopId, productId, session);
      }

      return { purchase, batches };
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, 'A purchase with this invoice number already exists for this supplier', [
        { field: 'invoiceNumber', message: 'Duplicate invoice number for this supplier' },
      ]);
    }
    throw error;
  }

  res.status(201).json(created);
});

// GET /api/purchases
export const listPurchases = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, supplierId, from, to, status = 'all', sort = '-purchaseDate' } = req.validatedQuery;

  const filter = { shopId: req.shopId };
  if (supplierId) filter.supplierId = supplierId;
  if (status !== 'all') filter.status = status;
  if (from || to) {
    filter.purchaseDate = {};
    if (from) filter.purchaseDate.$gte = istDayStart(from);
    if (to) filter.purchaseDate.$lte = istDayEnd(to);
  }

  const direction = sort.startsWith('-') ? -1 : 1;
  const sortBy = { [sort.replace('-', '')]: direction, _id: -1 };

  const [purchases, totalItems] = await Promise.all([
    Purchase.find(filter)
      .populate('supplierId', 'name phone')
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit),
    Purchase.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(totalItems / limit);
  res.json({
    purchases,
    pagination: { page, limit, totalItems, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
  });
});

// GET /api/purchases/:id
export const getPurchase = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findOne({ _id: req.params.id, shopId: req.shopId })
    .populate('supplierId', 'name phone email')
    .populate('items.productId', 'name sku unit');
  if (!purchase) throw new ApiError(404, 'Purchase not found');

  const batches = await Batch.find({ shopId: req.shopId, purchaseId: purchase._id }).sort({ createdAt: 1 });
  res.json({ purchase, batches });
});

// POST /api/purchases/:id/cancel (owner only)
export const cancelPurchase = asyncHandler(async (req, res) => {
  const purchase = await mongoose.connection.transaction(async (session) => {
    const existing = await Purchase.findOne({ _id: req.params.id, shopId: req.shopId }).session(session);
    if (!existing) throw new ApiError(404, 'Purchase not found');
    if (existing.status === 'cancelled') throw new ApiError(409, 'This purchase is already cancelled');

    const batches = await Batch.find({ shopId: req.shopId, purchaseId: existing._id }).session(session);
    const usedBatch = batches.find((b) => b.quantityRemaining < b.quantityReceived);
    if (usedBatch) {
      throw new ApiError(409, 'This purchase cannot be cancelled because some of its stock has already been sold or adjusted');
    }

    await Batch.deleteMany({ shopId: req.shopId, purchaseId: existing._id }, { session });

    const productIds = [...new Set(existing.items.map((i) => String(i.productId)))];
    for (const productId of productIds) {
      await recalculateStock(req.shopId, productId, session);
    }

    existing.status = 'cancelled';
    await existing.save({ session });
    return existing;
  });

  res.json({ message: 'Purchase cancelled and stock reversed', purchase });
});
