import mongoose from 'mongoose';
import Batch from '../models/Batch.js';
import Forecast from '../models/Forecast.js';
import Product from '../models/Product.js';
import Sale from '../models/Sale.js';
import {
  checkMlHealth,
  getReorderRecommendations,
  predictDemand,
} from '../services/mlService.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { todayInIndia } from '../utils/dates.js';
import { roundQty } from '../utils/numbers.js';
import { generateForecastsSchema } from '../validators/forecast.validators.js';

const MIN_ML_HISTORY_DAYS = 15;
const DEFAULT_LOOKBACK_DAYS = 90;
const DEFAULT_COVER_DAYS = 7;
const DEFAULT_SERVICE_Z = 1.65;
const RECENT_WINDOW_DAYS = 28;
const DISCRETE_UNITS = new Set(['pcs', 'pack', 'dozen', 'box']);
const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const toIstDay = (date) => {
  if (!date) return null;
  return new Date(new Date(date).getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);
};

const toExpiryDay = (expiryDate) => {
  if (!expiryDate) return null;
  return new Date(expiryDate).toISOString().slice(0, 10);
};

const addDays = (dateStr, days) => {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
};

const diffDays = (fromDateStr, toDateStr) => {
  const from = new Date(`${fromDateStr}T00:00:00.000Z`);
  const to = new Date(`${toDateStr}T00:00:00.000Z`);
  return Math.max(0, Math.round((to - from) / 86400000));
};

export const buildHistoryWindow = (today, lookbackDays = DEFAULT_LOOKBACK_DAYS) => {
  const lastCompletedDay = addDays(today, -1);
  const startDateStr = addDays(lastCompletedDay, -(lookbackDays - 1));
  return {
    lastCompletedDay,
    startDateStr,
    startInstant: new Date(`${startDateStr}T00:00:00.000+05:30`),
    endInstant: new Date(`${today}T00:00:00.000+05:30`),
  };
};

// A day is a stockout only when end-of-day usable stock is 0 and nothing was
// sold. Sold-out days with sales are kept because real demand may have been higher.
export const isStockoutDay = (endStock, qtySold) => endStock <= 0 && qtySold <= 0;

export const buildEndOfDayStockMap = (batches, batchAllocMap, historyDates) => {
  const eodStockMap = new Map();
  if (!historyDates.length) return eodStockMap;

  const prepared = batches.map((batch) => {
    const bid = String(batch._id);
    const allocs = (batchAllocMap.get(bid) || []).slice().sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    return {
      quantityReceived: Number(batch.quantityReceived || 0),
      receivedDay: toIstDay(batch.receivedAt),
      expiryDay: toExpiryDay(batch.expiryDate),
      allocs,
      idx: 0,
      cumulativeSold: 0,
    };
  });

  for (const d of historyDates) {
    let totalUsable = 0;
    for (const b of prepared) {
      while (b.idx < b.allocs.length && b.allocs[b.idx].day <= d) {
        b.cumulativeSold += b.allocs[b.idx].quantity;
        b.idx += 1;
      }
      if (b.receivedDay && d < b.receivedDay) continue;
      if (b.expiryDay && b.expiryDay < d) continue;
      const remaining = Math.max(0, roundQty(b.quantityReceived - b.cumulativeSold));
      totalUsable += remaining;
    }
    eodStockMap.set(d, roundQty(totalUsable));
  }

  return eodStockMap;
};

export const buildProductHistory = ({
  firstDay,
  startDateStr,
  lastCompletedDay,
  lookbackDays = DEFAULT_LOOKBACK_DAYS,
  dailyMap,
  eodStockMap = null,
  recentWindowDays = RECENT_WINDOW_DAYS,
}) => {
  if (!firstDay || firstDay > lastCompletedDay) {
    return { historyDays: 0, seriesStart: null, recentDailySales: [], historyDates: [] };
  }

  const historyDays = Math.min(lookbackDays, diffDays(firstDay, lastCompletedDay) + 1);
  const seriesStart = firstDay > startDateStr ? firstDay : startDateStr;

  const historyDates = [];
  for (let d = seriesStart; d <= lastCompletedDay; d = addDays(d, 1)) {
    historyDates.push(d);
  }

  const recentStart = addDays(lastCompletedDay, -(recentWindowDays - 1));
  const effectiveRecentStart = recentStart > seriesStart ? recentStart : seriesStart;
  const recentDailySales = [];
  for (let d = effectiveRecentStart; d <= lastCompletedDay; d = addDays(d, 1)) {
    const qtySold = dailyMap.get(d) ?? 0;
    // Sold-out days with sales are kept; real demand may have been higher.
    if (eodStockMap && isStockoutDay(eodStockMap.get(d) ?? 0, qtySold)) continue;
    recentDailySales.push(qtySold);
  }

  // If every day in the recent 28-day window is a stockout, fall back to the
  // latest 28 non-stockout days within the lookback window.
  if (eodStockMap && recentDailySales.length === 0) {
    for (let d = effectiveRecentStart; d > seriesStart; ) {
      d = addDays(d, -1);
      const qtySold = dailyMap.get(d) ?? 0;
      if (isStockoutDay(eodStockMap.get(d) ?? 0, qtySold)) continue;
      recentDailySales.push(qtySold);
      if (recentDailySales.length >= recentWindowDays) break;
    }
    recentDailySales.reverse();
  }

  return { historyDays, seriesStart, recentDailySales, historyDates };
};

const truncateReason = (text) => {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (clean.length <= 300) return clean;
  return `${clean.slice(0, 297)}...`;
};

const parseGenerateBody = (body) => {
  const parsed = generateForecastsSchema.safeParse(body || {});
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new ApiError(400, firstIssue?.message || 'Invalid forecast request parameters');
  }
  return parsed.data;
};

const sanitizeMlHealth = (health) => ({
  status: health.status || 'ok',
  modelLoaded: Boolean(health.model_loaded),
  featureCount: health.feature_count ?? null,
  horizonDays: health.horizon_days ?? 7,
  trainedOn: health.trained_on ?? null,
  trainRange: health.train_range ?? null,
  testRange: health.test_range ?? null,
  metrics: health.metrics ?? null,
});

const runShopForecasts = async ({
  shopId,
  productIds = null,
  coverDays = DEFAULT_COVER_DAYS,
  lookbackDays = DEFAULT_LOOKBACK_DAYS,
  serviceZ = DEFAULT_SERVICE_Z,
  requireAllRequested = false,
}) => {
  const shopObjectId = new mongoose.Types.ObjectId(String(shopId));
  const productFilter = { shopId: shopObjectId, isActive: true };
  if (Array.isArray(productIds) && productIds.length > 0) {
    const uniqueIds = [...new Set(productIds.map(String))];
    productFilter._id = { $in: uniqueIds.map((id) => new mongoose.Types.ObjectId(id)) };
  }

  const products = await Product.find(productFilter)
    .populate('supplierId', 'name leadTimeDays')
    .lean();

  if (requireAllRequested && Array.isArray(productIds) && productIds.length > 0) {
    const foundIds = new Set(products.map((p) => String(p._id)));
    const missing = [...new Set(productIds.map(String))].filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      throw new ApiError(404, 'Product not found');
    }
  }

  if (products.length === 0) {
    return {
      status: 'ok',
      count: 0,
      summary: {},
      mlPredictionsUsed: 0,
      trainedOn: null,
      disclaimer: null,
      recommendations: [],
    };
  }

  const selectedIds = products.map((p) => p._id);
  const today = todayInIndia();
  const { lastCompletedDay, startDateStr, startInstant, endInstant } = buildHistoryWindow(
    today,
    lookbackDays
  );

  const [allBatches, salesRows, firstSaleRows, batchAllocRows] = await Promise.all([
    Batch.find({
      shopId: shopObjectId,
      productId: { $in: selectedIds },
    })
      .select('productId quantityReceived quantityRemaining expiryDate receivedAt')
      .lean(),
    Sale.aggregate([
      {
        $match: {
          shopId: shopObjectId,
          status: 'completed',
          soldAt: { $gte: startInstant, $lt: endInstant },
        },
      },
      { $unwind: '$items' },
      { $match: { 'items.productId': { $in: selectedIds } } },
      {
        $group: {
          _id: {
            productId: '$items.productId',
            day: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$soldAt',
                timezone: 'Asia/Kolkata',
              },
            },
          },
          qtySold: { $sum: '$items.quantity' },
        },
      },
    ]),
    Sale.aggregate([
      {
        $match: {
          shopId: shopObjectId,
          status: 'completed',
        },
      },
      { $unwind: '$items' },
      { $match: { 'items.productId': { $in: selectedIds } } },
      {
        $group: {
          _id: '$items.productId',
          firstDay: {
            $min: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$soldAt',
                timezone: 'Asia/Kolkata',
              },
            },
          },
        },
      },
    ]),
    Sale.aggregate([
      {
        $match: {
          shopId: shopObjectId,
          status: 'completed',
          soldAt: { $lt: endInstant },
        },
      },
      { $unwind: '$items' },
      { $match: { 'items.productId': { $in: selectedIds } } },
      { $unwind: '$items.allocations' },
      {
        $group: {
          _id: {
            productId: '$items.productId',
            batchId: '$items.allocations.batchId',
            day: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$soldAt',
                timezone: 'Asia/Kolkata',
              },
            },
          },
          qtyAllocated: { $sum: '$items.allocations.quantity' },
        },
      },
    ]),
  ]);

  const batchMap = new Map();
  const batchesByProduct = new Map();
  for (const b of allBatches) {
    const pid = String(b.productId);
    if (!batchesByProduct.has(pid)) batchesByProduct.set(pid, []);
    batchesByProduct.get(pid).push(b);

    const remaining = Number(b.quantityRemaining || 0);
    if (remaining > 0) {
      if (!batchMap.has(pid)) batchMap.set(pid, { onHand: 0, expired: 0 });
      const info = batchMap.get(pid);
      info.onHand = roundQty(info.onHand + remaining);
      const expiryDay = toExpiryDay(b.expiryDate);
      if (expiryDay && expiryDay < today) {
        info.expired = roundQty(info.expired + remaining);
      }
    }
  }

  const batchAllocByProduct = new Map();
  for (const row of batchAllocRows) {
    const pid = String(row._id.productId);
    const bid = String(row._id.batchId);
    if (!batchAllocByProduct.has(pid)) batchAllocByProduct.set(pid, new Map());
    const pMap = batchAllocByProduct.get(pid);
    if (!pMap.has(bid)) pMap.set(bid, []);
    pMap.get(bid).push({ day: row._id.day, quantity: roundQty(row.qtyAllocated || 0) });
  }

  const salesMap = new Map();
  for (const row of salesRows) {
    const pid = String(row._id.productId);
    if (!salesMap.has(pid)) salesMap.set(pid, new Map());
    salesMap.get(pid).set(row._id.day, roundQty(row.qtySold || 0));
  }

  const firstSaleMap = new Map(firstSaleRows.map((row) => [String(row._id), row.firstDay]));

  const mlRecords = [];
  const mlEligibleIds = [];
  const productMeta = new Map();

  for (const product of products) {
    const pid = String(product._id);
    const batchInfo = batchMap.get(pid) || {
      onHand: roundQty(product.stockQuantity || 0),
      expired: 0,
    };
    const dailyMap = salesMap.get(pid) || new Map();
    const firstDay = firstSaleMap.get(pid);

    const initialSeriesStart = firstDay && firstDay <= lastCompletedDay
      ? (firstDay > startDateStr ? firstDay : startDateStr)
      : null;
    const initialHistoryDates = [];
    if (initialSeriesStart) {
      for (let d = initialSeriesStart; d <= lastCompletedDay; d = addDays(d, 1)) {
        initialHistoryDates.push(d);
      }
    }

    const eodStockMap = buildEndOfDayStockMap(
      batchesByProduct.get(pid) || [],
      batchAllocByProduct.get(pid) || new Map(),
      initialHistoryDates
    );

    const { historyDays, seriesStart, recentDailySales, historyDates } = buildProductHistory({
      firstDay,
      startDateStr,
      lastCompletedDay,
      lookbackDays,
      dailyMap,
      eodStockMap,
    });

    productMeta.set(pid, {
      product,
      onHand: batchInfo.onHand,
      expired: batchInfo.expired,
      usableStock: Math.max(0, roundQty(batchInfo.onHand - batchInfo.expired)),
      historyDays,
      recentDailySales,
    });

    if (seriesStart && historyDays >= MIN_ML_HISTORY_DAYS) {
      mlEligibleIds.push(pid);
      for (const d of historyDates) {
        const qtySold = dailyMap.get(d) ?? 0;
        const endStock = roundQty(eodStockMap.get(d) ?? 0);
        // Sold-out days with sales are kept (not marked as stockout); real demand may have been higher.
        const isStockout = isStockoutDay(endStock, qtySold);
        mlRecords.push({
          date: d,
          product_id: pid,
          product_name: product.name,
          category: product.category || 'General',
          daily_quantity_sold: qtySold,
          selling_price: product.sellingPrice || 0,
          stock_available: roundQty(endStock + qtySold),
          is_stockout: isStockout,
          is_demand_spike: false,
          data_source: 'live_store_sales',
        });
      }
    }
  }

  const predictionMap = new Map();
  let trainedOn = null;
  let disclaimer = null;
  let horizonDays = 7;

  if (mlEligibleIds.length > 0 && mlRecords.length > 0) {
    const predictResponse = await predictDemand(mlRecords, mlEligibleIds);
    trainedOn = predictResponse.trained_on || null;
    disclaimer = predictResponse.disclaimer || null;
    horizonDays = Number(predictResponse.horizon_days) || 7;
    for (const pred of predictResponse.predictions || []) {
      const predPid = String(pred.product_id);
      if (productMeta.has(predPid)) {
        predictionMap.set(predPid, pred);
      }
    }
  }

  const reorderItems = products.map((product) => {
    const pid = String(product._id);
    const meta = productMeta.get(pid);
    const pred = predictionMap.get(pid);
    const leadTimeDays = Number.isInteger(product.supplierId?.leadTimeDays)
      ? product.supplierId.leadTimeDays
      : 2;

    return {
      product_id: pid,
      product_name: product.name,
      unit: product.unit || 'pcs',
      on_hand_stock: meta.onHand,
      expired_stock_qty: meta.expired,
      on_order_qty: 0,
      lead_time_days: leadTimeDays,
      forecast_7d_qty: pred ? Number(pred.predicted_7d_qty) : null,
      history_days: meta.historyDays,
      recent_daily_sales: meta.recentDailySales,
      product_reorder_level: roundQty(product.reorderLevel || 0),
      service_z: serviceZ,
      cover_days: coverDays,
      min_order_qty: 0,
      order_multiple: DISCRETE_UNITS.has(product.unit) ? 1 : 0,
    };
  });

  const reorderResponse = await getReorderRecommendations(reorderItems);
  const now = new Date();
  const bulkOps = [];
  const enrichedRecommendations = [];

  for (const rec of reorderResponse.recommendations || []) {
    const pid = String(rec.product_id);
    const meta = productMeta.get(pid);
    if (!meta) continue;

    const pred = predictionMap.get(pid);
    const usedMl = rec.demand_source === 'ml_forecast_7d' && Boolean(pred);
    const predictedDemand = usedMl
      ? roundQty(pred.predicted_7d_qty)
      : roundQty((rec.avg_daily_demand || 0) * horizonDays);
    const method = usedMl ? 'random_forest' : 'moving_average';
    const suggestedQty = roundQty(rec.recommended_qty || 0);

    bulkOps.push({
      updateOne: {
        filter: { shopId: shopObjectId, productId: meta.product._id },
        update: {
          $set: {
            shopId: shopObjectId,
            productId: meta.product._id,
            horizonDays,
            predictedDemand,
            stockAtForecast: meta.usableStock,
            suggestedReorderQuantity: suggestedQty,
            method,
            historyDays: meta.historyDays,
            reason: truncateReason(rec.explanation),
            generatedAt: now,
          },
        },
        upsert: true,
      },
    });

    enrichedRecommendations.push({
      ...rec,
      productId: pid,
      productName: meta.product.name,
      category: meta.product.category || 'General',
      supplierName: meta.product.supplierId?.name || null,
      expiredStockQty: meta.expired,
      predictedDemand,
      method,
      historyDays: meta.historyDays,
      horizonDays,
      generatedAt: now.toISOString(),
    });
  }

  if (bulkOps.length > 0) {
    await Forecast.bulkWrite(bulkOps);
  }

  return {
    status: 'ok',
    count: enrichedRecommendations.length,
    summary: reorderResponse.summary || {},
    mlPredictionsUsed: predictionMap.size,
    trainedOn,
    disclaimer,
    recommendations: enrichedRecommendations,
  };
};

export const getMlHealth = asyncHandler(async (req, res) => {
  try {
    const health = await checkMlHealth();
    res.json({
      status: health.status || 'ok',
      mlServiceOnline: true,
      ml: sanitizeMlHealth(health),
    });
  } catch (err) {
    res.status(503).json({
      status: 'unavailable',
      mlServiceOnline: false,
      message: err.message,
    });
  }
});

export const listForecasts = asyncHandler(async (req, res) => {
  const forecasts = await Forecast.find({ shopId: req.shopId })
    .populate({
      path: 'productId',
      select: 'name sku category unit sellingPrice stockQuantity reorderLevel supplierId isActive',
      populate: {
        path: 'supplierId',
        select: 'name leadTimeDays',
      },
    })
    .sort({ suggestedReorderQuantity: -1, updatedAt: -1 })
    .lean();

  res.json({
    status: 'ok',
    count: forecasts.length,
    forecasts,
  });
});

export const generateForecasts = asyncHandler(async (req, res) => {
  const { productIds, coverDays, lookbackDays, serviceZ } = parseGenerateBody(req.body);
  const result = await runShopForecasts({
    shopId: req.shopId,
    productIds,
    coverDays,
    lookbackDays,
    serviceZ,
    requireAllRequested: Boolean(productIds?.length),
  });
  res.json(result);
});

export const getShopForecast = asyncHandler(async (req, res) => {
  const result = await runShopForecasts({ shopId: req.shopId });
  res.json(result);
});

export const getProductForecast = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!OBJECT_ID_REGEX.test(productId || '')) {
    throw new ApiError(400, 'Invalid product ID');
  }

  const result = await runShopForecasts({
    shopId: req.shopId,
    productIds: [productId],
    requireAllRequested: true,
  });

  res.json({
    status: 'ok',
    trainedOn: result.trainedOn,
    disclaimer: result.disclaimer,
    forecast: result.recommendations[0] || null,
  });
});
