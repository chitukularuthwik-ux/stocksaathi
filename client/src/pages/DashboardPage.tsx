import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { DashboardSkeleton } from '../components/dashboard/DashboardSkeleton';
import { MetricCard } from '../components/dashboard/MetricCard';
import { SalesTrendChart } from '../components/dashboard/SalesTrendChart';
import { SectionCard } from '../components/dashboard/SectionCard';
import { TopProductsChart } from '../components/dashboard/TopProductsChart';
import { EmptyState } from '../components/ui/EmptyState';
import { useStore } from '../context/StoreContext';
import { WEEKLY_SALES_SERIES } from '../data/seed';
import {
  buildRecentTransactions,
  computeDashboardMetrics,
  computeTopSellingProducts,
  type TransactionType,
} from '../utils/dashboard';
import { formatDateIST, formatINR, formatQty, todayInIST } from '../utils/format';
import { getStockHealth } from '../utils/inventory';

export function DashboardPage() {
  const { products, sales, purchases, suppliers, shop } = useStore();
  const [searchParams] = useSearchParams();
  const [chartMode, setChartMode] = useState<'both' | 'revenue' | 'profit'>('both');
  const [txFilter, setTxFilter] = useState<'all' | TransactionType>('all');
  const [refreshing, setRefreshing] = useState(false);

  const forcedState = searchParams.get('state');
  const isLoading = refreshing || forcedState === 'loading';
  const isEmptyPreview = forcedState === 'empty';

  const activeProducts = isEmptyPreview ? [] : products;
  const activeSales = isEmptyPreview ? [] : sales;
  const activePurchases = isEmptyPreview ? [] : purchases;
  const activeSuppliersList = isEmptyPreview ? [] : suppliers;
  const activeChartSeries = isEmptyPreview ? [] : WEEKLY_SALES_SERIES;

  const today = todayInIST();
  const hasSalesToday = activeSales.some(
    (s) => s.status === 'completed' && s.soldDateIST === today
  );
  const latestSaleDate = activeSales
    .filter((s) => s.status === 'completed')
    .map((s) => s.soldDateIST)
    .sort()
    .at(-1);
  const salesReferenceDate = hasSalesToday ? today : latestSaleDate ?? today;

  const metrics = useMemo(
    () =>
      computeDashboardMetrics(
        activeProducts,
        activeSales,
        activeSuppliersList,
        salesReferenceDate,
        14
      ),
    [activeProducts, activeSales, activeSuppliersList, salesReferenceDate]
  );

  const topProducts = useMemo(
    () => computeTopSellingProducts(activeSales, 5),
    [activeSales]
  );

  const transactions = useMemo(
    () => buildRecentTransactions(activeSales, activePurchases, txFilter, 6),
    [activeSales, activePurchases, txFilter]
  );

  const handleRefresh = () => {
    setRefreshing(true);
    window.setTimeout(() => setRefreshing(false), 650);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {shop.name}
            <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
            {formatDateIST(today)}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isLoading}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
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

      {isLoading ? (
        <DashboardSkeleton />
      ) : (
        <>
          <section
            aria-label="Store key metrics"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <MetricCard
              label="Total products"
              value={String(metrics.totalProducts)}
              subtext={`${metrics.activeSuppliers} active suppliers`}
            />
            <MetricCard
              label="Total inventory value"
              value={formatINR(Math.round(metrics.inventoryValue))}
              subtext="Batch cost valuation"
            />
            <MetricCard
              label="Today's sales"
              value={formatINR(metrics.todaysSalesRevenue)}
              subtext={
                metrics.todaysSalesCount > 0
                  ? hasSalesToday
                    ? `${metrics.todaysSalesCount} completed invoices today`
                    : `${metrics.todaysSalesCount} invoices · ${formatDateIST(salesReferenceDate)} (sample)`
                  : 'No completed sales yet'
              }
            />
            <MetricCard
              label="Estimated gross profit"
              value={formatINR(metrics.estimatedGrossProfit)}
              subtext={
                metrics.grossMarginPct > 0
                  ? `${metrics.grossMarginPct.toFixed(1)}% gross margin`
                  : 'Margin updates after sales'
              }
            />
          </section>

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
              {activeChartSeries.length === 0 ? (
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
                <SalesTrendChart data={activeChartSeries} mode={chartMode} />
              )}
            </SectionCard>

            <SectionCard
              className="lg:col-span-5"
              title="Top-selling products"
              description="Ranked by completed sales revenue"
              action={
                <Link to="/sales" className="text-xs font-medium text-[#0F766E] hover:text-[#115E59]">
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

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SectionCard
              title="Low-stock products"
              description={`${metrics.lowStockProducts.length} items at or below reorder level`}
              noPadding
              action={
                <Link to="/products" className="text-xs font-medium text-[#0F766E] hover:text-[#115E59]">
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
                      <div key={product.id} className="flex items-center justify-between gap-4 px-6 py-3.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{product.name}</p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            {product.sku}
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
                <Link to="/products" className="text-xs font-medium text-[#0F766E] hover:text-[#115E59]">
                  View batches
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
                    <div key={batch.key} className="flex items-center justify-between gap-4 px-6 py-3.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{batch.productName}</p>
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
                              tx.status === 'cancelled' ? 'text-red-700' : 'text-emerald-700'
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
