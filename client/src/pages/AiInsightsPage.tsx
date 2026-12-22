import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, RefreshCw, Search } from 'lucide-react';
import { extractApiError } from '../api/client';
import {
  generateForecasts,
  getForecastHealth,
  getLiveForecasts,
  listSavedForecasts,
  type ForecastHealthResponse,
  type ForecastRecommendation,
} from '../api/forecastApi';
import { listSales } from '../api/saleApi';
import { FormAlert } from '../components/auth/FormAlert';
import { MetricCard } from '../components/dashboard/MetricCard';
import { SectionCard } from '../components/dashboard/SectionCard';
import { ForecastSkeleton } from '../components/insights/ForecastSkeleton';
import { HistoryVsForecastChart } from '../components/insights/HistoryVsForecastChart';
import { ModelEvaluationSection } from '../components/insights/ModelEvaluationSection';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';
import type { Sale } from '../types';
import {
  buildHistoryVsForecastSeries,
  classifyForecastRecommendations,
  formatDemandMethod,
  formatForecastStatus,
  MIN_ML_HISTORY_DAYS,
} from '../utils/aiInsights';
import {
  formatDateIST,
  formatQty,
  isWholeNumberUnit,
  todayInIST,
} from '../utils/format';
import { buildCsvContent, downloadCsv } from '../utils/inventory';

type TableFilter = 'all' | 'at_risk' | 'reorder' | 'healthy' | 'needs_history';

const COVER_OPTIONS = [7, 14, 30] as const;

function formatApiError(err: unknown, fallback: string): string {
  const normalized = extractApiError(err, fallback);
  const details = Object.entries(normalized.fieldErrors)
    .map(([field, msg]) => `${field}: ${msg}`)
    .join(', ');
  return details ? `${normalized.message} (${details})` : normalized.message;
}

export function AiInsightsPage() {
  const { shopId, user } = useAuth();
  const isOwner = user?.role === 'owner';
  const today = todayInIST();

  const [recommendations, setRecommendations] = useState<ForecastRecommendation[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [health, setHealth] = useState<ForecastHealthResponse | null>(null);
  const [healthError, setHealthError] = useState('');
  const [trainedOn, setTrainedOn] = useState<string | null>(null);
  const [disclaimer, setDisclaimer] = useState<string | null>(null);
  const [usingSavedSnapshot, setUsingSavedSnapshot] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState('all');
  const [coverDays, setCoverDays] = useState<number>(7);
  const [filter, setFilter] = useState<TableFilter>('all');
  const [search, setSearch] = useState('');
  const [exported, setExported] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadInsights = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    setNotice('');
    setHealthError('');
    setUsingSavedSnapshot(false);

    try {
      const [healthRes, forecastRes, salesRes] = await Promise.allSettled([
        getForecastHealth(),
        getLiveForecasts(),
        listSales({ limit: 100, status: 'completed', sort: '-soldAt' }),
      ]);

      if (healthRes.status === 'fulfilled') {
        setHealth(healthRes.value);
      } else {
        setHealth(null);
        setHealthError(
          formatApiError(healthRes.reason, 'ML forecasting service is offline.')
        );
      }

      if (salesRes.status === 'fulfilled') {
        setSales(salesRes.value.sales);
      } else {
        setSales([]);
      }

      if (forecastRes.status === 'fulfilled') {
        setRecommendations(forecastRes.value.recommendations);
        setTrainedOn(forecastRes.value.trainedOn);
        setDisclaimer(forecastRes.value.disclaimer);
      } else {
        const liveErr = formatApiError(forecastRes.reason, 'Could not generate live forecasts.');
        try {
          const saved = await listSavedForecasts();
          setRecommendations(saved);
          if (saved.length > 0) {
            setUsingSavedSnapshot(true);
            setNotice(
              `Live ML service is unavailable (${liveErr}). Showing your last saved forecasts instead.`
            );
          } else {
            setError(liveErr);
          }
        } catch {
          setRecommendations([]);
          setError(liveErr);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const handleRefresh = async () => {
    if (!shopId) return;
    setRefreshing(true);
    setError('');
    setNotice('');
    try {
      const [healthRes, forecastRes, salesRes] = await Promise.allSettled([
        getForecastHealth(),
        isOwner ? generateForecasts({ coverDays }) : getLiveForecasts(),
        listSales({ limit: 100, status: 'completed', sort: '-soldAt' }),
      ]);

      if (healthRes.status === 'fulfilled') {
        setHealth(healthRes.value);
        setHealthError('');
      } else {
        setHealth(null);
        setHealthError(formatApiError(healthRes.reason, 'ML service unavailable.'));
      }

      if (salesRes.status === 'fulfilled') {
        setSales(salesRes.value.sales);
      }

      if (forecastRes.status === 'fulfilled') {
        setRecommendations(forecastRes.value.recommendations);
        setTrainedOn(forecastRes.value.trainedOn);
        setDisclaimer(forecastRes.value.disclaimer);
        setUsingSavedSnapshot(false);
        setNotice(
          isOwner
            ? `Forecasts updated using a ${coverDays}-day target cover.`
            : 'Forecasts refreshed.'
        );
      } else {
        setError(formatApiError(forecastRes.reason, 'Could not refresh forecasts.'));
      }
    } finally {
      setRefreshing(false);
    }
  };

  const partition = useMemo(
    () => classifyForecastRecommendations(recommendations),
    [recommendations]
  );

  const selectedProduct = useMemo(
    () =>
      selectedProductId === 'all'
        ? null
        : recommendations.find((r) => r.productId === selectedProductId) ?? null,
    [recommendations, selectedProductId]
  );

  const chartSeries = useMemo(
    () => buildHistoryVsForecastSeries(sales, recommendations, selectedProductId, today, 14, 7),
    [sales, recommendations, selectedProductId, today]
  );

  const filteredRecommendations = useMemo(() => {
    let base: ForecastRecommendation[] = recommendations;
    if (filter === 'at_risk') base = partition.atRisk;
    else if (filter === 'reorder') base = partition.reorderList;
    else if (filter === 'healthy') base = partition.healthy;
    else if (filter === 'needs_history') base = partition.insufficientHistory;

    const query = search.trim().toLowerCase();
    if (!query) return base;
    return base.filter(
      (rec) =>
        rec.productName.toLowerCase().includes(query) ||
        rec.category.toLowerCase().includes(query) ||
        (rec.supplierName ?? '').toLowerCase().includes(query)
    );
  }, [recommendations, partition, filter, search]);

  const handleExportCsv = () => {
    if (filteredRecommendations.length === 0) return;
    const csv = buildCsvContent(
      [
        'Product',
        'Category',
        'Supplier',
        'Status',
        'Method',
        'History Days',
        'Usable Stock',
        'Expired Stock',
        'Predicted 7d Demand',
        'Avg Daily Demand',
        'Reorder Point',
        'Safety Stock',
        'Lead Time (days)',
        'Suggested Order Qty',
        'Unit',
        'Explanation',
      ],
      filteredRecommendations.map((r) => [
        r.productName,
        r.category,
        r.supplierName ?? '',
        formatForecastStatus(r.status).label,
        formatDemandMethod(r.demandSource, r.method),
        r.historyDays,
        Math.max(0, r.onHandStock - r.expiredStockQty),
        r.expiredStockQty,
        r.predictedDemand,
        r.avgDailyDemand,
        r.reorderPoint,
        r.safetyStock,
        r.leadTimeDays,
        r.recommendedQty,
        r.unit,
        r.explanation,
      ])
    );
    downloadCsv(`stocksaathi-ai-insights-${today}.csv`, csv);
    setExported(true);
    window.setTimeout(() => setExported(false), 2500);
  };

  const latestGeneratedAt = recommendations[0]?.generatedAt;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            AI Insights
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            7-day demand forecasts, stockout risk, and plain-English reorder guidance
            {latestGeneratedAt ? (
              <>
                <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
                <span className="tabular-nums">
                  Updated {formatDateIST(latestGeneratedAt, true)}
                </span>
              </>
            ) : null}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:flex-nowrap">
          {isOwner && (
            <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
              <span className="whitespace-nowrap">Cover</span>
              <select
                value={coverDays}
                onChange={(e) => setCoverDays(Number(e.target.value))}
                aria-label="Target stock cover days"
                className="bg-transparent font-medium text-slate-900 focus:outline-none"
              >
                {COVER_OPTIONS.map((days) => (
                  <option key={days} value={days}>
                    {days} days
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || filteredRecommendations.length === 0}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {exported ? 'Exported' : 'Export CSV'}
          </button>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading || refreshing}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F766E] px-4 text-xs font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {refreshing
              ? 'Updating…'
              : isOwner
                ? 'Generate forecasts'
                : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <FormAlert
          variant="error"
          message={error}
          action={
            <button
              type="button"
              onClick={loadInsights}
              className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
            >
              Retry
            </button>
          }
        />
      )}

      {notice && (
        <FormAlert
          variant={usingSavedSnapshot ? 'error' : 'success'}
          message={notice}
        />
      )}

      {disclaimer && trainedOn?.toLowerCase().includes('synthetic') && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
          <strong className="font-semibold">Heads up:</strong> {disclaimer}
        </div>
      )}

      {loading ? (
        <ForecastSkeleton />
      ) : recommendations.length === 0 && error ? null : recommendations.length === 0 ? (
        <div className="space-y-6">
          <SectionCard
            title="No forecasts yet"
            description="Add active products and record sales to unlock 7-day demand estimates and reorder advice."
          >
            <EmptyState
              title="Your shop needs products before forecasting"
              description="Once products and daily sales are recorded, AI Insights will show predicted demand, stockout risk, and suggested purchase quantities."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <Link
                    to="/products"
                    className="inline-flex h-9 items-center rounded-lg bg-[#0F766E] px-4 text-xs font-medium text-white hover:bg-[#115E59]"
                  >
                    Go to Products
                  </Link>
                  <Link
                    to="/sales"
                    className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Record sales
                  </Link>
                </div>
              }
            />
          </SectionCard>
          <ModelEvaluationSection health={health} healthError={healthError} />
        </div>
      ) : (
        <>
          <section
            aria-label="AI forecast summary metrics"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <MetricCard
              label="Predicted demand (next 7 days)"
              value={`${partition.kpis.totalPredicted7dUnits}`}
              subtext={`${partition.kpis.mlCount} ML forecast · ${partition.kpis.fallbackCount} sales-avg fallback`}
            />
            <MetricCard
              label="Products at stockout risk"
              value={String(partition.kpis.atRiskCount)}
              subtext={
                partition.kpis.atRiskCount === 0
                  ? 'All active items above reorder point'
                  : 'Out of stock or below reorder point'
              }
            />
            <MetricCard
              label="Suggested reorder total"
              value={`${partition.kpis.totalSuggestedUnits}`}
              subtext={`${partition.kpis.reorderNowCount} ${partition.kpis.reorderNowCount === 1 ? 'product needs' : 'products need'} ordering`}
            />
            <MetricCard
              label="Insufficient sales history"
              value={String(partition.kpis.insufficientCount)}
              subtext={`Fewer than ${MIN_ML_HISTORY_DAYS} days logged for ML`}
            />
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <SectionCard
              className="lg:col-span-8"
              title="Historical versus predicted sales"
              description="Solid line shows actual completed sales (IST). Dashed line shows the predicted 7-day daily average."
              action={
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  aria-label="Select product for sales forecast chart"
                  className="h-9 max-w-[210px] truncate rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="all">All products (total units)</option>
                  {recommendations.map((rec) => (
                    <option key={rec.productId} value={rec.productId}>
                      {rec.productName} ({rec.unit})
                    </option>
                  ))}
                </select>
              }
            >
              <HistoryVsForecastChart
                data={chartSeries}
                todayIST={today}
                unitLabel={selectedProduct ? selectedProduct.unit : 'units'}
              />
              {selectedProduct ? (
                <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span className="font-medium text-slate-900">
                    {selectedProduct.productName}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="tabular-nums">
                    Next 7 days:{' '}
                    {formatQty(
                      selectedProduct.predictedDemand,
                      selectedProduct.unit,
                      !isWholeNumberUnit(selectedProduct.unit)
                    )}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>
                    Source: {formatDemandMethod(selectedProduct.demandSource, selectedProduct.method)}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="tabular-nums">
                    {selectedProduct.historyDays} days history
                  </span>
                </div>
              ) : (
                <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  Tip: pick a single product from the dropdown to avoid mixing units (like kg and pcs).
                  Actual sales come from completed invoices; dashed values are forecast averages.
                </p>
              )}
            </SectionCard>

            <SectionCard
              className="lg:col-span-4"
              title="Stockout risk watch"
              description="Most urgent items ranked by days of cover remaining"
              noPadding
              action={
                <Link
                  to="/purchases?new=1"
                  className="whitespace-nowrap text-xs font-medium text-[#0F766E] hover:text-[#115E59]"
                >
                  New purchase
                </Link>
              }
            >
              {partition.atRisk.length === 0 ? (
                <EmptyState
                  title="No stockout risk right now"
                  description="Every active product is currently above its reorder point based on recent demand and supplier lead time."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {partition.atRisk.slice(0, 6).map((rec) => {
                    const statusMeta = formatForecastStatus(rec.status);
                    const isFractional = !isWholeNumberUnit(rec.unit);
                    return (
                      <div key={rec.productId} className="px-6 py-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {rec.productName}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                              Usable{' '}
                              {formatQty(
                                Math.max(0, rec.onHandStock - rec.expiredStockQty),
                                rec.unit,
                                isFractional
                              )}
                              <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                              {rec.daysOfCoverOnHand === null
                                ? 'No sales rate'
                                : `~${rec.daysOfCoverOnHand.toFixed(1)}d cover`}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className={`text-xs font-semibold ${statusMeta.textClass}`}>
                              {statusMeta.label}
                            </p>
                            {rec.recommendedQty > 0 && (
                              <p className="mt-0.5 font-mono text-xs text-slate-700 tabular-nums">
                                Order {formatQty(rec.recommendedQty, rec.unit, isFractional)}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          </div>

          <SectionCard
            title="Demand forecasts & suggested reorders"
            description="Every recommendation includes plain-English reasoning based on your stock, lead time, and sales history"
            noPadding
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter products…"
                    aria-label="Filter forecast products"
                    className="h-8 w-44 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-700 focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <div className="inline-flex max-w-full flex-wrap rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      ['all', 'All'],
                      ['at_risk', 'At risk'],
                      ['reorder', 'Reorder'],
                      ['healthy', 'Healthy'],
                      ['needs_history', 'Needs history'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        filter === key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            }
          >
            {filteredRecommendations.length === 0 ? (
              <EmptyState
                title="No matching products"
                description="Try clearing your search term or switching to another status tab."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setSearch('');
                    }}
                    className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Reset filters
                  </button>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Product &amp; explanation</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Usable stock</th>
                      <th className="px-4 py-3 text-right">7-day forecast</th>
                      <th className="px-4 py-3 text-right">Reorder point</th>
                      <th className="px-4 py-3 text-right">Suggested order</th>
                      <th className="px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRecommendations.map((rec) => {
                      const statusMeta = formatForecastStatus(rec.status);
                      const isFractional = !isWholeNumberUnit(rec.unit);
                      const usableStock = Math.max(0, rec.onHandStock - rec.expiredStockQty);
                      return (
                        <tr
                          key={rec.productId}
                          className="align-top transition-colors hover:bg-slate-50/60"
                        >
                          <td className="max-w-md px-6 py-4">
                            <p className="font-medium text-slate-900">
                              {rec.productName}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {rec.category}
                              <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                              {formatDemandMethod(rec.demandSource, rec.method)}
                              <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                              {rec.supplierName ?? 'No supplier'} ({rec.leadTimeDays}d lead)
                            </p>
                            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                              {rec.explanation}
                            </p>
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap">
                            <span className={`text-xs font-semibold ${statusMeta.textClass}`}>
                              {statusMeta.label}
                            </span>
                            {rec.historyDays > 0 && (
                              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                                {rec.historyDays}d history
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                            {formatQty(usableStock, rec.unit, isFractional)}
                            {rec.expiredStockQty > 0 && (
                              <p className="mt-0.5 font-sans text-xs text-red-700">
                                {formatQty(rec.expiredStockQty, rec.unit, isFractional)} expired excl.
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                            {formatQty(rec.predictedDemand, rec.unit, true)}
                            <p className="mt-0.5 font-sans text-xs text-slate-500 tabular-nums">
                              {rec.avgDailyDemand.toFixed(2)}/day
                            </p>
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                            {formatQty(rec.reorderPoint, rec.unit, true)}
                            {rec.safetyStock > 0 && (
                              <p className="mt-0.5 font-sans text-xs text-slate-500 tabular-nums">
                                +{rec.safetyStock} safety
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {rec.recommendedQty > 0
                              ? formatQty(rec.recommendedQty, rec.unit, isFractional)
                              : '0'}
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap">
                            {rec.recommendedQty > 0 ? (
                              <Link
                                to="/purchases?new=1"
                                className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#0F766E] transition-colors hover:bg-[#F0FDFA] hover:border-[#0F766E]/40"
                              >
                                Order stock
                              </Link>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSelectedProductId(rec.productId)}
                                className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              >
                                View chart
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          <SectionCard
            title="Products with insufficient sales history"
            description={`Products with fewer than ${MIN_ML_HISTORY_DAYS} days of recorded sales use safe fallbacks until enough history builds up`}
            noPadding
          >
            {partition.insufficientHistory.length === 0 ? (
              <EmptyState
                title="All products qualify for ML forecasting"
                description={`Every active product has at least ${MIN_ML_HISTORY_DAYS} days of sales history recorded.`}
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {partition.insufficientHistory.map((rec) => {
                  const daysRemaining = Math.max(0, MIN_ML_HISTORY_DAYS - rec.historyDays);
                  const progressPct = Math.min(
                    100,
                    Math.round((rec.historyDays / MIN_ML_HISTORY_DAYS) * 100)
                  );
                  return (
                    <div
                      key={rec.productId}
                      className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900">
                          {rec.productName}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {rec.category}
                          <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                          Fallback: {formatDemandMethod(rec.demandSource, rec.method)}
                          <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                          {daysRemaining > 0
                            ? `${daysRemaining} more ${daysRemaining === 1 ? 'day' : 'days'} needed for ML forecast`
                            : 'Ready on next forecast run'}
                        </p>
                      </div>
                      <div className="w-full shrink-0 sm:w-48">
                        <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                          <span>History progress</span>
                          <span className="font-mono font-medium text-slate-900">
                            {rec.historyDays}/{MIN_ML_HISTORY_DAYS}d
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-[#0F766E] transition-all duration-200"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>

          <ModelEvaluationSection health={health} healthError={healthError} />
        </>
      )}
    </div>
  );
}
