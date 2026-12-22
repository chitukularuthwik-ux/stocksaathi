import type { ForecastRecommendation, MlModelMetrics } from '../api/forecastApi';
import type { Sale } from '../types';
import { roundQty } from './format';

export const MIN_ML_HISTORY_DAYS = 15;

export interface HistoryForecastPoint {
  date: string;
  label: string;
  kind: 'actual' | 'forecast';
  actualUnits: number | null;
  predictedUnits: number | null;
}

export interface ForecastPartition {
  atRisk: ForecastRecommendation[];
  reorderList: ForecastRecommendation[];
  insufficientHistory: ForecastRecommendation[];
  healthy: ForecastRecommendation[];
  coveredByOrder: ForecastRecommendation[];
  kpis: {
    totalProducts: number;
    totalPredicted7dUnits: number;
    mlCount: number;
    fallbackCount: number;
    atRiskCount: number;
    reorderNowCount: number;
    insufficientCount: number;
    totalSuggestedUnits: number;
  };
}

export interface ModelComparisonSummary {
  baselineMae: number;
  baselineRmse: number;
  baselineWape: number | null;
  rfMae: number;
  rfRmse: number;
  rfWape: number | null;
  maeDelta: number;
  maeDeltaPct: number | null;
  rmseDelta: number;
  rmseDeltaPct: number | null;
  rfBeatsBaseline: boolean;
}

export function addCalendarDays(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day + days, 12, 0));
  return dt.toISOString().slice(0, 10);
}

export function formatShortLabelIST(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day, 6, 30));
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(dt);
}

export function buildHistoryVsForecastSeries(
  sales: Sale[],
  recommendations: ForecastRecommendation[],
  selectedProductId: string,
  todayIST: string,
  lookbackDays = 14,
  horizonDays = 7
): HistoryForecastPoint[] {
  const dailyActualMap = new Map<string, number>();

  for (const sale of sales) {
    if (sale.status !== 'completed') continue;
    const day = sale.soldDateIST || sale.soldAt.slice(0, 10);
    for (const item of sale.items) {
      if (selectedProductId !== 'all' && item.productId !== selectedProductId) continue;
      dailyActualMap.set(day, roundQty((dailyActualMap.get(day) ?? 0) + item.quantity));
    }
  }

  const scopedRecs =
    selectedProductId === 'all'
      ? recommendations
      : recommendations.filter((r) => r.productId === selectedProductId);

  const predictedDailyTotal = roundQty(
    scopedRecs.reduce((sum, rec) => {
      const h = rec.horizonDays > 0 ? rec.horizonDays : horizonDays;
      const daily = rec.avgDailyDemand > 0 ? rec.avgDailyDemand : rec.predictedDemand / h;
      return sum + Math.max(0, daily);
    }, 0)
  );

  const points: HistoryForecastPoint[] = [];
  const startDate = addCalendarDays(todayIST, -(lookbackDays - 1));

  for (let i = 0; i < lookbackDays; i += 1) {
    const date = addCalendarDays(startDate, i);
    points.push({
      date,
      label: formatShortLabelIST(date),
      kind: 'actual',
      actualUnits: roundQty(dailyActualMap.get(date) ?? 0),
      predictedUnits: i === lookbackDays - 1 && scopedRecs.length > 0 ? roundQty(dailyActualMap.get(date) ?? 0) : null,
    });
  }

  if (scopedRecs.length > 0) {
    for (let dayOffset = 1; dayOffset <= horizonDays; dayOffset += 1) {
      const date = addCalendarDays(todayIST, dayOffset);
      points.push({
        date,
        label: formatShortLabelIST(date),
        kind: 'forecast',
        actualUnits: null,
        predictedUnits: predictedDailyTotal,
      });
    }
  }

  return points;
}

export function isStockoutRisk(rec: ForecastRecommendation): boolean {
  if (rec.status === 'out_of_stock' || rec.status === 'reorder_now') return true;
  if (rec.daysOfCoverOnHand !== null && rec.daysOfCoverOnHand <= rec.leadTimeDays && rec.avgDailyDemand > 0) {
    return true;
  }
  return false;
}

export function classifyForecastRecommendations(
  recommendations: ForecastRecommendation[]
): ForecastPartition {
  const atRisk: ForecastRecommendation[] = [];
  const reorderList: ForecastRecommendation[] = [];
  const insufficientHistory: ForecastRecommendation[] = [];
  const healthy: ForecastRecommendation[] = [];
  const coveredByOrder: ForecastRecommendation[] = [];

  let totalPredicted7dUnits = 0;
  let mlCount = 0;
  let fallbackCount = 0;
  let totalSuggestedUnits = 0;

  for (const rec of recommendations) {
    totalPredicted7dUnits += Math.max(0, rec.predictedDemand);
    totalSuggestedUnits += Math.max(0, rec.recommendedQty);

    if (rec.demandSource === 'ml_forecast_7d' || rec.method === 'random_forest') {
      mlCount += 1;
    } else {
      fallbackCount += 1;
    }

    if (rec.historyDays < MIN_ML_HISTORY_DAYS || rec.status === 'insufficient_data' || rec.demandSource === 'product_reorder_fallback') {
      insufficientHistory.push(rec);
    }

    if (rec.recommendedQty > 0 || rec.shouldReorder) {
      reorderList.push(rec);
    }

    if (rec.status === 'covered_by_order') {
      coveredByOrder.push(rec);
    } else if (isStockoutRisk(rec)) {
      atRisk.push(rec);
    } else if (rec.status === 'healthy') {
      healthy.push(rec);
    }
  }

  const urgencySort = (a: ForecastRecommendation, b: ForecastRecommendation) => {
    const rank = (r: ForecastRecommendation) => {
      if (r.status === 'out_of_stock') return 0;
      if (r.status === 'reorder_now') return 1;
      return 2;
    };
    const rankDiff = rank(a) - rank(b);
    if (rankDiff !== 0) return rankDiff;
    const coverA = a.daysOfCoverOnHand ?? Number.POSITIVE_INFINITY;
    const coverB = b.daysOfCoverOnHand ?? Number.POSITIVE_INFINITY;
    if (coverA !== coverB) return coverA - coverB;
    return b.recommendedQty - a.recommendedQty;
  };

  atRisk.sort(urgencySort);
  reorderList.sort((a, b) => b.recommendedQty - a.recommendedQty);
  insufficientHistory.sort((a, b) => a.historyDays - b.historyDays);

  return {
    atRisk,
    reorderList,
    insufficientHistory,
    healthy,
    coveredByOrder,
    kpis: {
      totalProducts: recommendations.length,
      totalPredicted7dUnits: roundQty(totalPredicted7dUnits),
      mlCount,
      fallbackCount,
      atRiskCount: atRisk.length,
      reorderNowCount: reorderList.length,
      insufficientCount: insufficientHistory.length,
      totalSuggestedUnits: roundQty(totalSuggestedUnits),
    },
  };
}

export function formatDemandMethod(demandSource: string, method?: string): string {
  if (demandSource === 'ml_forecast_7d' || method === 'random_forest') {
    return 'ML forecast (Random Forest)';
  }
  if (demandSource === 'historical_mean' || method === 'moving_average') {
    return 'Recent sales average';
  }
  if (demandSource === 'product_reorder_fallback') {
    return 'Manual reorder level';
  }
  if (demandSource === 'insufficient_data') {
    return 'Not enough sales yet';
  }
  return 'Sales estimate';
}

export function formatForecastStatus(status: string): {
  label: string;
  textClass: string;
} {
  switch (status) {
    case 'out_of_stock':
      return { label: 'Out of stock', textClass: 'text-red-700' };
    case 'reorder_now':
      return { label: 'Reorder now', textClass: 'text-amber-700' };
    case 'covered_by_order':
      return { label: 'Covered by order', textClass: 'text-sky-700' };
    case 'insufficient_data':
      return { label: 'Needs history', textClass: 'text-slate-600' };
    default:
      return { label: 'Healthy', textClass: 'text-emerald-700' };
  }
}

export function computeModelComparison(
  metrics: MlModelMetrics | null | undefined
): ModelComparisonSummary | null {
  const ma = metrics?.moving_average_7d;
  const rf = metrics?.random_forest;
  if (
    !ma ||
    !rf ||
    !Number.isFinite(ma.mae) ||
    !Number.isFinite(ma.rmse) ||
    !Number.isFinite(rf.mae) ||
    !Number.isFinite(rf.rmse)
  ) {
    return null;
  }

  const maeDelta = Math.round((rf.mae - ma.mae) * 100) / 100;
  const rmseDelta = Math.round((rf.rmse - ma.rmse) * 100) / 100;
  const maeDeltaPct = ma.mae > 0 ? Math.round(((rf.mae - ma.mae) / ma.mae) * 1000) / 10 : null;
  const rmseDeltaPct = ma.rmse > 0 ? Math.round(((rf.rmse - ma.rmse) / ma.rmse) * 1000) / 10 : null;

  return {
    baselineMae: Math.round(ma.mae * 100) / 100,
    baselineRmse: Math.round(ma.rmse * 100) / 100,
    baselineWape: Number.isFinite(ma.wape_pct) ? Math.round((ma.wape_pct as number) * 10) / 10 : null,
    rfMae: Math.round(rf.mae * 100) / 100,
    rfRmse: Math.round(rf.rmse * 100) / 100,
    rfWape: Number.isFinite(rf.wape_pct) ? Math.round((rf.wape_pct as number) * 10) / 10 : null,
    maeDelta,
    maeDeltaPct,
    rmseDelta,
    rmseDeltaPct,
    rfBeatsBaseline: rf.mae < ma.mae && rf.rmse < ma.rmse,
  };
}
