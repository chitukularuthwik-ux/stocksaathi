import test from 'node:test';
import assert from 'node:assert/strict';
import type { ForecastRecommendation } from '../api/forecastApi';
import type { Sale } from '../types';
import {
  buildHistoryVsForecastSeries,
  classifyForecastRecommendations,
  computeModelComparison,
  formatDemandMethod,
  formatForecastStatus,
  isStockoutRisk,
} from './aiInsights';

function makeRec(overrides: Partial<ForecastRecommendation>): ForecastRecommendation {
  return {
    productId: 'p1',
    productName: 'Oil',
    category: 'Oils & Ghee',
    supplierName: 'UK Traders',
    unit: 'pcs',
    status: 'healthy',
    demandSource: 'historical_mean',
    method: 'moving_average',
    avgDailyDemand: 2,
    predictedDemand: 14,
    horizonDays: 7,
    historyDays: 5,
    leadTimeDays: 2,
    safetyStock: 2,
    reorderPoint: 6,
    onHandStock: 10,
    expiredStockQty: 0,
    onOrderQty: 0,
    inventoryPosition: 10,
    targetStockLevel: 20,
    daysOfCoverOnHand: 5,
    recommendedQty: 0,
    shouldReorder: false,
    explanation: 'Stock is healthy.',
    generatedAt: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

function makeSale(dateIST: string, productId: string, quantity: number, status: 'completed' | 'cancelled' = 'completed'): Sale {
  return {
    id: `s-${dateIST}-${productId}-${quantity}`,
    invoiceNumber: 'INV-1',
    soldAt: `${dateIST}T10:00:00.000Z`,
    soldDateIST: dateIST,
    paymentMethod: 'cash',
    status,
    items: [
      {
        productId,
        productName: 'Item',
        unit: 'pcs',
        quantity,
        unitPrice: 100,
        lineTotal: 100 * quantity,
        lineCost: 80 * quantity,
        allocations: [],
      },
    ],
    subtotal: 100 * quantity,
    discount: 0,
    totalAmount: 100 * quantity,
    totalCost: 80 * quantity,
    estimatedGrossProfit: 20 * quantity,
    recordedBy: 'Owner',
  };
}

test('buildHistoryVsForecastSeries separates actual past days and predicted future days', () => {
  const sales = [
    makeSale('2026-12-20', 'p1', 4),
    makeSale('2026-12-21', 'p1', 6),
    makeSale('2026-12-22', 'p1', 5),
    makeSale('2026-12-22', 'p1', 99, 'cancelled'),
  ];
  const recs = [makeRec({ productId: 'p1', avgDailyDemand: 3.5, predictedDemand: 24.5, horizonDays: 7 })];

  const series = buildHistoryVsForecastSeries(sales, recs, 'p1', '2026-12-22', 3, 7);
  assert.equal(series.length, 10);
  assert.equal(series[0].kind, 'actual');
  assert.equal(series[0].actualUnits, 4);
  assert.equal(series[0].predictedUnits, null);
  assert.equal(series[2].date, '2026-12-22');
  assert.equal(series[2].actualUnits, 5);
  assert.equal(series[2].predictedUnits, 5);
  assert.equal(series[3].date, '2026-12-23');
  assert.equal(series[3].kind, 'forecast');
  assert.equal(series[3].actualUnits, null);
  assert.equal(series[3].predictedUnits, 3.5);
});

test('buildHistoryVsForecastSeries filters by selected product', () => {
  const sales = [makeSale('2026-12-22', 'p1', 3), makeSale('2026-12-22', 'p2', 10)];
  const recs = [
    makeRec({ productId: 'p1', avgDailyDemand: 2, predictedDemand: 14 }),
    makeRec({ productId: 'p2', avgDailyDemand: 8, predictedDemand: 56 }),
  ];

  const allSeries = buildHistoryVsForecastSeries(sales, recs, 'all', '2026-12-22', 1, 7);
  assert.equal(allSeries[0].actualUnits, 13);
  assert.equal(allSeries[1].predictedUnits, 10);

  const p2Series = buildHistoryVsForecastSeries(sales, recs, 'p2', '2026-12-22', 1, 7);
  assert.equal(p2Series[0].actualUnits, 10);
  assert.equal(p2Series[1].predictedUnits, 8);
});

test('classifyForecastRecommendations partitions urgency, reorders, and insufficient history accurately', () => {
  const recs = [
    makeRec({
      productId: 'p1',
      status: 'out_of_stock',
      demandSource: 'ml_forecast_7d',
      method: 'random_forest',
      historyDays: 40,
      daysOfCoverOnHand: 0,
      recommendedQty: 30,
      shouldReorder: true,
      predictedDemand: 21,
    }),
    makeRec({
      productId: 'p2',
      status: 'reorder_now',
      demandSource: 'historical_mean',
      historyDays: 5,
      daysOfCoverOnHand: 1.5,
      recommendedQty: 12,
      shouldReorder: true,
      predictedDemand: 14,
    }),
    makeRec({
      productId: 'p3',
      status: 'covered_by_order',
      demandSource: 'ml_forecast_7d',
      method: 'random_forest',
      historyDays: 30,
      daysOfCoverOnHand: 1,
      recommendedQty: 0,
      predictedDemand: 28,
    }),
    makeRec({
      productId: 'p4',
      status: 'healthy',
      demandSource: 'historical_mean',
      historyDays: 3,
      daysOfCoverOnHand: 6,
      recommendedQty: 0,
      predictedDemand: 7,
    }),
  ];

  const result = classifyForecastRecommendations(recs);
  assert.equal(result.kpis.totalProducts, 4);
  assert.equal(result.kpis.mlCount, 2);
  assert.equal(result.kpis.fallbackCount, 2);
  assert.equal(result.kpis.atRiskCount, 2);
  assert.equal(result.atRisk[0].productId, 'p1');
  assert.equal(result.atRisk[1].productId, 'p2');
  assert.equal(result.kpis.reorderNowCount, 2);
  assert.equal(result.kpis.totalSuggestedUnits, 42);
  assert.equal(result.coveredByOrder.length, 1);
  assert.equal(result.insufficientHistory.length, 2);
  assert.equal(result.insufficientHistory[0].productId, 'p4');
  assert.equal(result.kpis.totalPredicted7dUnits, 70);
});

test('isStockoutRisk flags low cover days relative to supplier lead time', () => {
  assert.equal(isStockoutRisk(makeRec({ status: 'healthy', daysOfCoverOnHand: 1.5, leadTimeDays: 2, avgDailyDemand: 3 })), true);
  assert.equal(isStockoutRisk(makeRec({ status: 'healthy', daysOfCoverOnHand: 5, leadTimeDays: 2, avgDailyDemand: 3 })), false);
  assert.equal(isStockoutRisk(makeRec({ status: 'covered_by_order', daysOfCoverOnHand: 0.5, leadTimeDays: 3 })), true);
});

test('computeModelComparison returns null when metrics are absent and exact deltas when present', () => {
  assert.equal(computeModelComparison(null), null);
  assert.equal(computeModelComparison({}), null);

  const summary = computeModelComparison({
    moving_average_7d: { mae: 15.8548, rmse: 22.3319, wape_pct: 19.985 },
    random_forest: { mae: 11.7949, rmse: 16.8626, wape_pct: 14.867 },
  });
  assert.ok(summary);
  assert.equal(summary.baselineMae, 15.85);
  assert.equal(summary.rfMae, 11.79);
  assert.equal(summary.maeDelta, -4.06);
  assert.equal(summary.maeDeltaPct, -25.6);
  assert.equal(summary.rfBeatsBaseline, true);
});

test('formatDemandMethod and formatForecastStatus return clear human-readable labels', () => {
  assert.equal(formatDemandMethod('ml_forecast_7d'), 'ML forecast (Random Forest)');
  assert.equal(formatDemandMethod('historical_mean'), 'Recent sales average');
  assert.equal(formatForecastStatus('reorder_now').label, 'Reorder now');
  assert.equal(formatForecastStatus('covered_by_order').label, 'Covered by order');
});
