import mongoose from 'mongoose';
import Batch from '../models/Batch.js';
import Product from '../models/Product.js';
import Sale from '../models/Sale.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isExpired, todayInIndia } from '../utils/dates.js';
import { roundMoney, roundQty } from '../utils/numbers.js';
import { recalculateStock } from '../utils/stock.js';

const WHOLE_UNITS = new Set(['pcs', 'pack', 'dozen', 'box']);
const toObjectId = (v) => new mongoose.Types.ObjectId(String(v));

// Converts an IST calendar date ("YYYY-MM-DD") to its UTC start and end bounds.
const istDayStart = (dateStr) => new Date(`${dateStr}T00:00:00.000+05:30`);
const istDayEnd = (dateStr) => new Date(`${dateStr}T23:59:59.999+05:30`);

const formatSale = (sale) => {
  const obj = typeof sale.toJSON === 'function' ? sale.toJSON() : sale;
  return {
    ...obj,
    estimatedGrossProfit: roundMoney((obj.totalAmount || 0) - (obj.totalCost || 0)),
  };
};

// Earliest expiry first (FEFO), then oldest received first (FIFO).
const sortBatchesForSale = (batches) =>
  [...batches].sort((a, b) => {
    if (a.expiryDate && b.expiryDate) {
      return a.expiryDate - b.expiryDate || a.receivedAt - b.receivedAt || String(a._id).localeCompare(String(b._id));
    }
    if (a.expiryDate) return -1;
    if (b.expiryDate) return 1;
    return a.receivedAt - b.receivedAt || String(a._id).localeCompare(String(b._id));
  });

// POST /api/sales
export const createSale = asyncHandler(async (req, res) => {
  const { items, discount = 0, paymentMethod = 'cash', soldAt } = req.body;
  const today = todayInIndia();

  const sale = await mongoose.connection.transaction(async (session) => {
    const productIds = items.map((i) => i.productId);
    const products = await Product.find({
      _id: { $in: productIds },
      shopId: req.shopId,
      isActive: true,
    }).session(session);

    if (products.length !== productIds.length) {
      throw new ApiError(404, 'One or more products were not found in your shop');
    }

    const productMap = new Map(products.map((p) => [String(p._id), p]));
    const saleItems = [];

    for (const reqItem of items) {
      const product = productMap.get(String(reqItem.productId));

      if (WHOLE_UNITS.has(product.unit) && !Number.isInteger(reqItem.quantity)) {
        throw new ApiError(400, 'Validation failed', [
          { field: 'quantity', message: `${product.name} is sold in ${product.unit} and requires a whole number quantity` },
        ]);
      }

      const batches = await Batch.find({
        shopId: req.shopId,
        productId: product._id,
        quantityRemaining: { $gt: 0 },
      }).session(session);

      const usable = sortBatchesForSale(batches.filter((b) => !isExpired(b.expiryDate, today)));
      const available = roundQty(usable.reduce((sum, b) => sum + b.quantityRemaining, 0));

      if (available < reqItem.quantity) {
        throw new ApiError(
          409,
          `Insufficient non-expired stock for ${product.name}: requested ${reqItem.quantity} ${product.unit}, available ${available} ${product.unit}`
        );
      }

      let needed = reqItem.quantity;
      let lineCostTotal = 0;
      const allocations = [];

      for (const batch of usable) {
        if (needed <= 0) break;
        const take = roundQty(Math.min(needed, batch.quantityRemaining));

        // Guard against concurrent sales taking the same batch stock.
        const updated = await Batch.updateOne(
          { _id: batch._id, shopId: req.shopId, quantityRemaining: { $gte: take } },
          { $inc: { quantityRemaining: -take } },
          { session }
        );
        if (updated.modifiedCount !== 1) {
          throw new ApiError(409, `Stock for ${product.name} changed while recording the sale. Please try again.`);
        }

        allocations.push({ batchId: batch._id, quantity: take });
        lineCostTotal += take * (batch.costPrice || 0);
        needed = roundQty(needed - take);
      }

      await recalculateStock(req.shopId, product._id, session);

      saleItems.push({
        productId: product._id,
        name: product.name,
        unit: product.unit,
        quantity: reqItem.quantity,
        unitPrice: reqItem.unitPrice ?? product.sellingPrice,
        costPrice: roundMoney(lineCostTotal / reqItem.quantity),
        allocations,
      });
    }

    const [created] = await Sale.create(
      [
        {
          shopId: req.shopId,
          items: saleItems,
          discount,
          paymentMethod,
          ...(soldAt && { soldAt }),
          createdBy: req.user._id,
        },
      ],
      { session }
    );

    return created;
  });

  res.status(201).json({ sale: formatSale(sale) });
});

// GET /api/sales
export const listSales = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, from, to, paymentMethod, status = 'all', sort = '-soldAt' } = req.validatedQuery;

  const filter = { shopId: req.shopId };
  if (status !== 'all') filter.status = status;
  if (paymentMethod) filter.paymentMethod = paymentMethod;
  if (from || to) {
    filter.soldAt = {};
    if (from) filter.soldAt.$gte = istDayStart(from);
    if (to) filter.soldAt.$lte = istDayEnd(to);
  }

  const direction = sort.startsWith('-') ? -1 : 1;
  const sortBy = { [sort.replace('-', '')]: direction, _id: -1 };

  const [sales, totalItems] = await Promise.all([
    Sale.find(filter)
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit),
    Sale.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(totalItems / limit);
  res.json({
    sales: sales.map(formatSale),
    pagination: { page, limit, totalItems, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
  });
});

// GET /api/sales/:id
export const getSale = asyncHandler(async (req, res) => {
  const sale = await Sale.findOne({ _id: req.params.id, shopId: req.shopId });
  if (!sale) throw new ApiError(404, 'Sale not found');

  res.json({ sale: formatSale(sale) });
});

// POST /api/sales/:id/cancel (owner only)
export const cancelSale = asyncHandler(async (req, res) => {
  const sale = await mongoose.connection.transaction(async (session) => {
    const existing = await Sale.findOne({ _id: req.params.id, shopId: req.shopId }).session(session);
    if (!existing) throw new ApiError(404, 'Sale not found');
    if (existing.status === 'cancelled') throw new ApiError(409, 'This sale is already cancelled');

    for (const item of existing.items) {
      for (const alloc of item.allocations) {
        await Batch.updateOne(
          { _id: alloc.batchId, shopId: req.shopId },
          { $inc: { quantityRemaining: alloc.quantity } },
          { session }
        );
      }
      await recalculateStock(req.shopId, item.productId, session);
    }

    existing.status = 'cancelled';
    existing.cancelledAt = new Date();
    await existing.save({ session });
    return existing;
  });

  res.json({ message: 'Sale cancelled and stock restored', sale: formatSale(sale) });
});

// GET /api/sales/summary/daily?date=YYYY-MM-DD
export const getDailySummary = asyncHandler(async (req, res) => {
  const date = req.validatedQuery.date || todayInIndia();
  const match = {
    shopId: toObjectId(req.shopId),
    status: 'completed',
    soldAt: { $gte: istDayStart(date), $lte: istDayEnd(date) },
  };

  const [totals, byPayment] = await Promise.all([
    Sale.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          salesCount: { $sum: 1 },
          subtotal: { $sum: '$subtotal' },
          discount: { $sum: '$discount' },
          revenue: { $sum: '$totalAmount' },
          cost: { $sum: '$totalCost' },
        },
      },
    ]),
    Sale.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$paymentMethod',
          count: { $sum: 1 },
          revenue: { $sum: '$totalAmount' },
        },
      },
    ]),
  ]);

  const row = totals[0] ?? { salesCount: 0, subtotal: 0, discount: 0, revenue: 0, cost: 0 };
  const revenue = roundMoney(row.revenue);
  const cost = roundMoney(row.cost);

  res.json({
    date,
    summary: {
      salesCount: row.salesCount,
      subtotal: roundMoney(row.subtotal),
      discount: roundMoney(row.discount),
      revenue,
      cost,
      estimatedGrossProfit: roundMoney(revenue - cost),
    },
    byPaymentMethod: byPayment.map((p) => ({
      paymentMethod: p._id,
      count: p.count,
      revenue: roundMoney(p.revenue),
    })),
  });
});

// GET /api/sales/summary/monthly?month=YYYY-MM
export const getMonthlySummary = asyncHandler(async (req, res) => {
  const month = req.validatedQuery.month || todayInIndia().slice(0, 7);
  const [year, mon] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const startDate = `${month}-01`;
  const endDate = `${month}-${String(lastDay).padStart(2, '0')}`;

  const match = {
    shopId: toObjectId(req.shopId),
    status: 'completed',
    soldAt: { $gte: istDayStart(startDate), $lte: istDayEnd(endDate) },
  };

  const daily = await Sale.aggregate([
    { $match: match },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$soldAt', timezone: '+05:30' } },
        salesCount: { $sum: 1 },
        subtotal: { $sum: '$subtotal' },
        discount: { $sum: '$discount' },
        revenue: { $sum: '$totalAmount' },
        cost: { $sum: '$totalCost' },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const dailyBreakdown = daily.map((d) => {
    const revenue = roundMoney(d.revenue);
    const cost = roundMoney(d.cost);
    return {
      date: d._id,
      salesCount: d.salesCount,
      revenue,
      cost,
      estimatedGrossProfit: roundMoney(revenue - cost),
    };
  });

  const totals = daily.reduce(
    (acc, d) => ({
      salesCount: acc.salesCount + d.salesCount,
      subtotal: acc.subtotal + d.subtotal,
      discount: acc.discount + d.discount,
      revenue: acc.revenue + d.revenue,
      cost: acc.cost + d.cost,
    }),
    { salesCount: 0, subtotal: 0, discount: 0, revenue: 0, cost: 0 }
  );

  const revenue = roundMoney(totals.revenue);
  const cost = roundMoney(totals.cost);

  res.json({
    month,
    summary: {
      salesCount: totals.salesCount,
      subtotal: roundMoney(totals.subtotal),
      discount: roundMoney(totals.discount),
      revenue,
      cost,
      estimatedGrossProfit: roundMoney(revenue - cost),
    },
    dailyBreakdown,
  });
});
