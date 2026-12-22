import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { extractApiError } from '../api/client';
import {
  listNotifications,
  markNotificationRead,
  type AppNotification,
} from '../api/notificationApi';
import { getProduct, listProducts } from '../api/productApi';
import { listPurchases } from '../api/purchaseApi';
import {
  getDailySalesSummary,
  getMonthlySalesSummary,
  listSales,
  type DailySalesSummaryResponse,
} from '../api/saleApi';
import { listSuppliers } from '../api/supplierApi';
import { FormAlert } from '../components/auth/FormAlert';
import { DashboardSkeleton } from '../components/dashboard/DashboardSkeleton';
import { MetricCard } from '../components/dashboard/MetricCard';
import { SalesTrendChart } from '../components/dashboard/SalesTrendChart';
import { SectionCard } from '../components/dashboard/SectionCard';
import { TopProductsChart } from '../components/dashboard/TopProductsChart';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';
import type { DailySalesPoint, Product, Purchase, Sale, Supplier } from '../types';
import {
  buildRecentTransactions,
  computeDashboardMetrics,
  computeTopSellingProducts,
  type TransactionType,
} from '../utils/dashboard';
import { formatDateIST, formatINR, formatQty, todayInIST } from '../utils/format';
import { getStockHealth } from '../utils/inventory';
import { formatNotificationStatus } from '../utils/notifications';

function getLastNDaysIST(endDate: string, count: number): string[] {
  const [year, month, day] = endDate.split('-').map(Number);
  const dates: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const dt = new Date(Date.UTC(year, month - 1, day - i, 12, 0));
    dates.push(dt.toISOString().slice(0, 10));
  }
  return dates;
}

function getPreviousMonth(yyyyMm: string): string {
  const [year, month] = yyyyMm.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 2, 1, 12, 0));
  return dt.toISOString().slice(0, 7);
}

function formatShortDayIST(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day, 6, 30));
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(dt);
}

export function DashboardPage() {
  const { shop, shopId } = useAuth();
  const [chartMode, setChartMode] = useState<'both' | 'revenue' | 'profit'>('both');
  const [txFilter, setTxFilter] = useState<'all' | TransactionType>('all');

  const [products, setProducts] = useState<Product[]>([]);
  const [totalProductsCount, setTotalProductsCount] = useState(0);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [activeSuppliersCount, setActiveSuppliersCount] = useState(0);
  const [sales, setSales] = useState<Sale[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [dailySummary, setDailySummary] = useState<DailySalesSummaryResponse | null>(null);
  const [chartSeries, setChartSeries] = useState<DailySalesPoint[]>([]);
  const [activeAlerts, setActiveAlerts] = useState<AppNotification[]>([]);
  const [markingAlertId, setMarkingAlertId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const today = todayInIST();

  const loadDashboard = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    try {
      const currentMonth = today.slice(0, 7);
      const dayOfMonth = Number(today.slice(8, 10));
      const needsPrevMonth = dayOfMonth <= 7;
      const last7Dates = getLastNDaysIST(today, 7);

      const [
        productsRes,
        suppliersRes,
        salesRes,
        purchasesRes,
        todaySummaryRes,
        currentMonthRes,
        prevMonthRes,
        alertsRes,
      ] = await Promise.all([
        listProducts({ status: 'active', limit: 100 }),
        listSuppliers({ status: 'active', limit: 100 }),
        listSales({ limit: 50, sort: '-soldAt' }),
        listPurchases({ limit: 20, sort: '-purchaseDate' }),
        getDailySalesSummary(today),
        getMonthlySalesSummary(currentMonth),
        needsPrevMonth ? getMonthlySalesSummary(getPreviousMonth(currentMonth)) : Promise.resolve(null),
        listNotifications({ status: 'active', limit: 6 }).catch(() => null),
      ]);

      // Fetch real batch details for stocked or expiry-tracked products to compute batch cost value and 14-day expiry alerts
      const baseProducts = productsRes.products;
      const candidates = baseProducts.filter((p) => p.stockQuantity > 0 || p.trackExpiry);
      const detailResults = await Promise.allSettled(
        candidates.map((p) => getProduct(p.id))
      );
      const detailedMap = new Map<string, Product>();
      for (const result of detailResults) {
        if (result.status === 'fulfilled') {
          detailedMap.set(result.value.product.id, result.value.product);
        }
      }
      const hydratedProducts = baseProducts.map((p) => detailedMap.get(p.id) ?? p);

      const breakdownMap = new Map<
        string,
        { salesCount: number; revenue: number; profit: number }
      >();
      for (const row of prevMonthRes?.dailyBreakdown ?? []) {
        breakdownMap.set(row.date, {
          salesCount: row.salesCount,
          revenue: row.revenue,
          profit: row.estimatedGrossProfit,
        });
      }
      for (const row of currentMonthRes.dailyBreakdown ?? []) {
        breakdownMap.set(row.date, {
          salesCount: row.salesCount,
          revenue: row.revenue,
          profit: row.estimatedGrossProfit,
        });
      }

      const series: DailySalesPoint[] = last7Dates.map((date) => {
        const entry = breakdownMap.get(date);
        return {
          date,
          label: formatShortDayIST(date),
          revenue: entry?.revenue ?? 0,
          profit: entry?.profit ?? 0,
          salesCount: entry?.salesCount ?? 0,
        };
      });

      setProducts(hydratedProducts);
      setTotalProductsCount(productsRes.pagination?.totalItems ?? hydratedProducts.length);
      setSuppliers(suppliersRes.suppliers);
      setActiveSuppliersCount(
        suppliersRes.pagination?.totalItems ?? suppliersRes.suppliers.length
      );
      setSales(salesRes.sales);
      setPurchases(purchasesRes.purchases);
      setDailySummary(todaySummaryRes);
      setChartSeries(series);
      setActiveAlerts(alertsRes?.notifications ?? []);
    } catch (err) {
      setError(extractApiError(err, 'Could not load dashboard data.').message);
    } finally {
      setLoading(false);
    }
  }, [shopId, today]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const metrics = useMemo(
    () => computeDashboardMetrics(products, sales, suppliers, today, 14),
    [products, sales, suppliers, today]
  );

  const todaysRevenue = dailySummary?.summary.revenue ?? 0;
  const todaysCount = dailySummary?.summary.salesCount ?? 0;
  const todaysProfit = dailySummary?.summary.estimatedGrossProfit ?? 0;
  const todaysMarginPct =
    todaysRevenue > 0 ? Math.round((todaysProfit / todaysRevenue) * 1000) / 10 : 0;

  const hasChartSales = chartSeries.some((d) => d.salesCount > 0);

  const topProducts = useMemo(
    () => computeTopSellingProducts(sales, 5),
    [sales]
  );

  const transactions = useMemo(
    () => buildRecentTransactions(sales, purchases, txFilter, 6),
    [sales, purchases, txFilter]
  );

  const handleMarkAlertRead = async (alertId: string) => {
    setMarkingAlertId(alertId);
    try {
      const updated = await markNotificationRead(alertId);
      setActiveAlerts((prev) => prev.map((item) => (item.id === alertId ? updated : item)));
    } catch (err) {
      setError(extractApiError(err, 'Could not mark notification as read.').message);
    } finally {
      setMarkingAlertId(null);
    }
  };

  const unreadAlertsCount = activeAlerts.filter((a) => !a.isRead).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {shop?.name ?? 'My Shop'}
            <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
            {formatDateIST(today)}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/purchases?new=1"
            className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Record purchase
          </Link>
        </div>
      </div>

      {error && (
        <FormAlert
          variant="error"
          message={error}
          action={
            <button
              type="button"
              onClick={loadDashboard}
              className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
            >
              Retry
            </button>
          }
        />
      )}

      {loading ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* Primary KPI Cards */}
          <section
            aria-label="Store key metrics"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <MetricCard
              label="Total products"
              value={String(totalProductsCount)}
              subtext={`${activeSuppliersCount} active ${activeSuppliersCount === 1 ? 'supplier' : 'suppliers'}`}
            />
            <MetricCard
              label="Total inventory value"
              value={formatINR(Math.round(metrics.inventoryValue))}
              subtext="Batch cost valuation"
            />
            <MetricCard
              label="Today's sales"
              value={formatINR(todaysRevenue)}
              subtext={
                todaysCount > 0
                  ? `${todaysCount} completed ${todaysCount === 1 ? 'invoice' : 'invoices'} today`
                  : 'No completed sales today'
              }
            />
            <MetricCard
              label="Today's gross profit"
              value={formatINR(todaysProfit)}
              subtext={
                todaysCount > 0
                  ? `${todaysMarginPct.toFixed(1)}% gross margin`
                  : 'Updates after sales'
              }
            />
          </section>

          {activeAlerts.length > 0 && (
            <SectionCard
              title="Active stock & expiry alerts"
              description={
                unreadAlertsCount > 0
                  ? `${unreadAlertsCount} unread · ${activeAlerts.length} active stock and expiry notifications for this shop`
                  : `${activeAlerts.length} active stock and expiry notifications for this shop`
              }
              noPadding
              action={
                <Link
                  to="/notifications"
                  className="whitespace-nowrap text-xs font-medium text-[#0F766E] hover:text-[#115E59]"
                >
                  View all
                </Link>
              }
            >
              <div className="divide-y divide-slate-100">
                {activeAlerts.slice(0, 4).map((alert) => {
                  const statusMeta = formatNotificationStatus(alert.status, alert.type, alert.severity, alert.dedupeKey);
                  const isExpiry = alert.type === 'expiring_soon' || alert.type === 'expired';
                  return (
                    <div
                      key={alert.id}
                      className={`flex flex-col gap-2 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between ${alert.isRead ? 'bg-white' : 'bg-[#F0FDFA]/50'}`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">{alert.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          <span className={`font-semibold ${statusMeta.textClass}`}>{statusMeta.label}</span>
                          <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                          <span>{alert.isRead ? 'Read' : 'Unread'}</span>
                          <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                          <span>{alert.message}</span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Link
                          to={isExpiry ? '/expiry' : '/purchases?new=1'}
                          className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
                        >
                          {isExpiry ? 'View expiry' : 'Restock'}
                        </Link>
                        {!alert.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkAlertRead(alert.id)}
                            disabled={markingAlertId === alert.id}
                            aria-label={`Mark '${alert.title}' as read`}
                            className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {markingAlertId === alert.id ? 'Saving…' : 'Mark read'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          )}

          {/* Charts Row */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <SectionCard
              className="lg:col-span-7"
              title="Sales chart"
              description="7-day IST revenue and estimated gross profit"
              action={
                <div className="inline-flex rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      ['both', 'Both'],
                      ['revenue', 'Revenue'],
                      ['profit', 'Profit'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setChartMode(key)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        chartMode === key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              }
            >
              {!hasChartSales ? (
                <EmptyState
                  title="No sales data yet"
                  description="Record your first sale to start tracking daily IST revenue and profit."
                  action={
                    <Link
                      to="/sales?new=1"
                      className="inline-flex h-9 items-center rounded-lg bg-[#0F766E] px-4 text-xs font-medium text-white hover:bg-[#115E59]"
                    >
                      Record Sale
                    </Link>
                  }
                />
              ) : (
                <SalesTrendChart data={chartSeries} mode={chartMode} />
              )}
            </SectionCard>

            <SectionCard
              className="lg:col-span-5"
              title="Top-selling products"
              description="Ranked by recent completed sales revenue"
              action={
                <Link
                  to="/sales"
                  className="text-xs font-medium text-[#0F766E] hover:text-[#115E59]"
                >
                  View sales
                </Link>
              }
            >
              {topProducts.length === 0 ? (
                <EmptyState
                  title="No top products yet"
                  description="Best-selling items will appear here once invoices are recorded."
                />
              ) : (
                <TopProductsChart data={topProducts} />
              )}
            </SectionCard>
          </div>

          {/* Low-stock & Expiring Products */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SectionCard
              title="Low-stock products"
              description={`${metrics.lowStockProducts.length} items at or below reorder level`}
              noPadding
              action={
                <Link
                  to="/products"
                  className="text-xs font-medium text-[#0F766E] hover:text-[#115E59]"
                >
                  Manage stock
                </Link>
              }
            >
              {metrics.lowStockProducts.length === 0 ? (
                <EmptyState
                  title="All stock levels look healthy"
                  description="No products are currently below their reorder threshold."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {metrics.lowStockProducts.map((product) => {
                    const health = getStockHealth(product);
                    return (
                      <div
                        key={product.id}
                        className="flex items-center justify-between gap-4 px-6 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {product.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            {product.sku || 'No SKU'}
                            <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                            Reorder at {formatQty(product.reorderLevel, product.unit, product.isFractional)}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-mono text-sm font-medium text-slate-900 tabular-nums">
                            {formatQty(product.stockQuantity, product.unit, product.isFractional)}
                          </p>
                          <p
                            className={`text-xs font-medium ${
                              health === 'out_of_stock' ? 'text-red-700' : 'text-amber-700'
                            }`}
                          >
                            {health === 'out_of_stock' ? 'Out of stock' : 'Low stock'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="Expiring products"
              description="Active batches expiring within 14 days (IST)"
              noPadding
              action={
                <Link
                  to="/expiry"
                  className="text-xs font-medium text-[#0F766E] hover:text-[#115E59]"
                >
                  View expiry
                </Link>
              }
            >
              {metrics.expiringBatches.length === 0 ? (
                <EmptyState
                  title="No batches expiring soon"
                  description="All active batches have more than 14 days of shelf life remaining."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {metrics.expiringBatches.map((batch) => (
                    <div
                      key={batch.key}
                      className="flex items-center justify-between gap-4 px-6 py-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {batch.productName}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          Batch {batch.batchNumber}
                          <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                          Exp {formatDateIST(batch.expiryDate)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-sm font-medium text-slate-900 tabular-nums">
                          {formatQty(batch.quantityRemaining, batch.unit, batch.isFractional)}
                        </p>
                        <p
                          className={`text-xs font-medium ${
                            batch.daysLeft < 0 ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          {batch.daysLeft < 0
                            ? 'Expired'
                            : batch.daysLeft === 0
                              ? 'Expires today'
                              : `${batch.daysLeft}d left`}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>

          {/* Recent Transactions */}
          <SectionCard
            title="Recent transactions"
            description="Latest sales invoices and supplier purchases"
            noPadding
            action={
              <div className="inline-flex rounded-lg bg-slate-100 p-1">
                {(
                  [
                    ['all', 'All'],
                    ['sale', 'Sales'],
                    ['purchase', 'Purchases'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTxFilter(key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      txFilter === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            {transactions.length === 0 ? (
              <EmptyState
                title="No transactions found"
                description="Sales invoices and supplier purchases will appear here as you record them."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Reference</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Details</th>
                      <th className="px-4 py-3">Date (IST)</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transactions.map((tx) => (
                      <tr key={tx.id} className="transition-colors hover:bg-slate-50/60">
                        <td className="px-6 py-3.5 font-mono text-[13px] font-medium text-slate-900">
                          {tx.reference}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-medium capitalize text-slate-600">
                          {tx.type}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">{tx.party}</td>
                        <td className="px-4 py-3.5 text-slate-600 tabular-nums">
                          {formatDateIST(tx.displayDate)}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`text-xs font-medium capitalize ${
                              tx.status === 'cancelled'
                                ? 'text-red-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono font-medium text-slate-900 tabular-nums">
                          {formatINR(tx.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
