import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  PackageX,
  RefreshCw,
  Search,
  ShoppingCart,
} from 'lucide-react';
import { extractApiError } from '../api/client';
import { getProduct, listProducts } from '../api/productApi';
import { listSuppliers } from '../api/supplierApi';
import { FormAlert } from '../components/auth/FormAlert';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';
import type { Product, Supplier } from '../types';
import {
  buildExpiryRows,
  formatDaysRemaining,
  summarizeExpiry,
  type ExpiryBatchRow,
  type ExpiryStatus,
} from '../utils/expiry';
import { formatDateIST, formatINR, formatQty, todayInIST } from '../utils/format';
import { buildCsvContent, downloadCsv } from '../utils/inventory';
import { PRODUCT_CATEGORIES } from '../utils/productValidation';

type StatusTab = 'all' | 'expired' | 'soon' | 'healthy';
type WindowFilter = 'all' | '3' | '7' | '14' | '30';

const STATUS_BADGE_STYLES: Record<ExpiryStatus, { label: string; className: string }> = {
  expired: {
    label: 'Expired',
    className: 'border-red-200 bg-red-50 text-red-700',
  },
  critical: {
    label: 'Expiring ≤7d',
    className: 'border-orange-200 bg-orange-50 text-orange-800',
  },
  expiring_soon: {
    label: 'Expiring soon',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  healthy: {
    label: 'Healthy',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  depleted: {
    label: 'Depleted',
    className: 'border-slate-200 bg-slate-100 text-slate-600',
  },
};

export function ExpiryPage() {
  const { shopId } = useAuth();
  const referenceDate = todayInIST();

  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<StatusTab>('all');
  const [windowFilter, setWindowFilter] = useState<WindowFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showDepleted, setShowDepleted] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState<ExpiryBatchRow | null>(null);

  const loadExpiryData = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    try {
      const [productsRes, suppliersRes] = await Promise.all([
        listProducts({ status: 'active', limit: 100 }),
        listSuppliers({ status: 'active', limit: 100 }),
      ]);

      const candidates = productsRes.products.filter(
        (p) => p.trackExpiry || p.stockQuantity > 0
      );
      const detailResults = await Promise.allSettled(
        candidates.map((p) => getProduct(p.id))
      );

      const detailedMap = new Map<string, Product>();
      for (const result of detailResults) {
        if (result.status === 'fulfilled') {
          detailedMap.set(result.value.product.id, result.value.product);
        }
      }

      setProducts(productsRes.products.map((p) => detailedMap.get(p.id) ?? p));
      setSuppliers(suppliersRes.suppliers);
    } catch (err) {
      setError(extractApiError(err, 'Could not load expiry data.').message);
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    loadExpiryData();
  }, [loadExpiryData]);

  const allRows = useMemo(
    () => buildExpiryRows(products, suppliers, referenceDate, 30),
    [products, suppliers, referenceDate]
  );

  const summary = useMemo(() => summarizeExpiry(allRows), [allRows]);

  const categories = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORIES);
    for (const row of allRows) {
      if (row.category) set.add(row.category);
    }
    return Array.from(set);
  }, [allRows]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (!showDepleted && row.status === 'depleted') return false;
      if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
      if (statusTab === 'expired' && row.status !== 'expired') return false;
      if (
        statusTab === 'soon' &&
        row.status !== 'critical' &&
        row.status !== 'expiring_soon'
      ) {
        return false;
      }
      if (statusTab === 'healthy' && row.status !== 'healthy') return false;

      if (windowFilter !== 'all') {
        const maxDays = Number(windowFilter);
        if (row.daysRemaining > maxDays) return false;
      }

      if (!query) return true;
      return (
        row.productName.toLowerCase().includes(query) ||
        row.sku.toLowerCase().includes(query) ||
        row.batchNumber.toLowerCase().includes(query) ||
        row.supplierName.toLowerCase().includes(query)
      );
    });
  }, [allRows, search, statusTab, windowFilter, categoryFilter, showDepleted]);

  const handleExportCsv = () => {
    const csv = buildCsvContent(
      [
        'Product',
        'SKU',
        'Category',
        'Batch Number',
        'Quantity Remaining',
        'Unit',
        'Expiry Date',
        'Days Remaining',
        'Status',
        'Stock Value (INR)',
        'Supplier',
      ],
      filtered.map((row) => [
        row.productName,
        row.sku,
        row.category,
        row.batchNumber,
        row.quantityRemaining,
        row.unit,
        row.expiryDate,
        row.daysRemaining,
        STATUS_BADGE_STYLES[row.status].label,
        row.stockValue,
        row.supplierName,
      ])
    );
    downloadCsv(`stocksaathi-expiry-${referenceDate}.csv`, csv);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            Expiry Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Track batch expiry dates, flag expired stock blocked from FEFO sales, and act on upcoming warnings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadExpiryData}
            disabled={loading}
            className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <Link
            to="/purchases?new=1"
            className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F766E] px-4 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
          >
            <ShoppingCart className="h-4 w-4" />
            Record Purchase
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
              onClick={loadExpiryData}
              className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
            >
              Retry
            </button>
          }
        />
      )}

      {/* Warning Banners */}
      {!loading && (summary.expiredCount > 0 || summary.criticalCount > 0) && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="text-sm text-amber-950">
              <p className="font-semibold">
                {summary.expiredCount > 0
                  ? `${summary.expiredCount} expired ${summary.expiredCount === 1 ? 'batch' : 'batches'} require immediate removal`
                  : `${summary.criticalCount} ${summary.criticalCount === 1 ? 'batch is' : 'batches are'} expiring within 7 days`}
              </p>
              <p className="mt-0.5 text-xs text-amber-800">
                {summary.expiredCount > 0 && summary.criticalCount > 0
                  ? `${summary.criticalCount} additional ${summary.criticalCount === 1 ? 'batch expires' : 'batches expire'} within 7 days. `
                  : ''}
                Total at-risk inventory cost (expired + expiring within 30 days):{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {formatINR(summary.atRiskValue)}
                </span>
                . Expired batches are excluded from FEFO sales automatically.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {summary.expiredCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatusTab('expired');
                  setWindowFilter('all');
                }}
                className="h-8 rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
              >
                View expired ({summary.expiredCount})
              </button>
            )}
            {summary.criticalCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatusTab('soon');
                  setWindowFilter('7');
                }}
                className="h-8 rounded-lg border border-amber-300 bg-white px-3 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100/70"
              >
                View ≤7 days ({summary.criticalCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-4">
        <div className="border-r border-b border-slate-200 px-5 py-4 lg:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-500">Expired batches</p>
            <PackageX className="h-4 w-4 text-red-600" aria-hidden="true" />
          </div>
          <p className="mt-1 font-display text-xl font-semibold text-red-700 tabular-nums">
            {loading ? '—' : summary.expiredCount}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
            {loading ? 'Loading…' : `${formatINR(summary.expiredValue)} cost value`}
          </p>
        </div>

        <div className="border-b border-slate-200 px-5 py-4 lg:border-r lg:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-500">Expiring ≤7 days</p>
            <AlertTriangle className="h-4 w-4 text-orange-600" aria-hidden="true" />
          </div>
          <p className="mt-1 font-display text-xl font-semibold text-orange-700 tabular-nums">
            {loading ? '—' : summary.criticalCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Immediate markdown / FEFO priority</p>
        </div>

        <div className="border-r border-slate-200 px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-500">Expiring 8–30 days</p>
            <CalendarClock className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-1 font-display text-xl font-semibold text-amber-700 tabular-nums">
            {loading ? '—' : summary.expiringSoonCount}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
            {loading ? 'Loading…' : `${formatINR(summary.expiringSoonValue)} ≤30d value`}
          </p>
        </div>

        <div className="px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-500">Healthy (&gt;30 days)</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-1 font-display text-xl font-semibold text-emerald-700 tabular-nums">
            {loading ? '—' : summary.healthyCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {loading ? 'Loading…' : `Of ${summary.totalTracked} active batches`}
          </p>
        </div>
      </div>

      {/* Filters & Expiry Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="space-y-3 border-b border-slate-200 px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-sm">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product, SKU, batch, or supplier"
                aria-label="Search expiring batches"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="inline-flex flex-wrap self-start rounded-lg bg-slate-100 p-1 lg:self-auto">
              {(
                [
                  ['all', 'All'],
                  ['expired', 'Expired'],
                  ['soon', 'Expiring soon'],
                  ['healthy', 'Healthy'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusTab(key)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    statusTab === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={windowFilter}
                onChange={(e) => setWindowFilter(e.target.value as WindowFilter)}
                aria-label="Filter by expiry window"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none"
              >
                <option value="all">All dates</option>
                <option value="3">Expired or ≤3 days</option>
                <option value="7">Expired or ≤7 days</option>
                <option value="14">Expired or ≤14 days</option>
                <option value="30">Expired or ≤30 days</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter expiry batches by category"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none"
              >
                <option value="all">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={showDepleted}
                onChange={(e) => setShowDepleted(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              Show depleted (0 qty)
            </label>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500">
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-[#0F766E]"
            />
            Loading batch expiry dates…
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            title={allRows.length === 0 ? 'No expiry-tracked batches yet' : 'No batches match these filters'}
            description={
              allRows.length === 0
                ? 'Receive stock with an expiry date to track shelf life and FEFO alerts here.'
                : 'Try clearing the search query or switching to All dates to inspect every expiry-tracked batch.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Product</th>
                  <th className="px-4 py-3 whitespace-nowrap">Batch #</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Quantity</th>
                  <th className="px-4 py-3 whitespace-nowrap">Expiry date</th>
                  <th className="px-4 py-3 whitespace-nowrap">Days remaining</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Stock value</th>
                  <th className="px-5 py-3 whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => {
                  const badge = STATUS_BADGE_STYLES[row.status];
                  const rowTint =
                    row.status === 'expired'
                      ? 'bg-red-50/30 hover:bg-red-50/50'
                      : 'hover:bg-slate-50/70';

                  return (
                    <tr key={row.key} className={`transition-colors ${rowTint}`}>
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => setSelectedBatch(row)}
                          className="text-left font-medium text-slate-900 hover:text-[#0F766E]"
                        >
                          {row.productName}
                        </button>
                        <p className="mt-0.5 text-xs text-slate-500">
                          <span className="font-mono">{row.sku || 'No SKU'}</span>
                          <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                          {row.category}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[13px] font-medium whitespace-nowrap text-slate-800">
                        {row.batchNumber}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">
                        <p className="font-mono font-medium text-slate-900">
                          {formatQty(row.quantityRemaining, row.unit, row.isFractional)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          of {formatQty(row.initialQuantity, row.unit, row.isFractional)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-700 tabular-nums">
                        {formatDateIST(row.expiryDate)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                        <span
                          className={`text-xs font-semibold ${
                            row.status === 'expired'
                              ? 'text-red-700'
                              : row.status === 'critical'
                                ? 'text-orange-700'
                                : row.status === 'expiring_soon'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                          }`}
                        >
                          {row.status === 'depleted'
                            ? 'Sold out'
                            : formatDaysRemaining(row.daysRemaining)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono whitespace-nowrap text-slate-800 tabular-nums">
                        {formatINR(row.stockValue)}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Batch Expiry Detail Drawer */}
      <Drawer
        open={Boolean(selectedBatch)}
        onClose={() => setSelectedBatch(null)}
        title={selectedBatch?.productName ?? ''}
        subtitle={
          selectedBatch
            ? `Batch ${selectedBatch.batchNumber}${selectedBatch.sku ? ` · ${selectedBatch.sku}` : ''}`
            : undefined
        }
        footer={
          <Link
            to="/purchases?new=1"
            onClick={() => setSelectedBatch(null)}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
          >
            <ShoppingCart className="h-4 w-4" />
            Order replacement stock
          </Link>
        }
      >
        {selectedBatch && (
          <div className="space-y-5 text-sm">
            {selectedBatch.status === 'expired' && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
                This batch passed its expiry date on{' '}
                <span className="font-semibold">{formatDateIST(selectedBatch.expiryDate)}</span>.
                StockSaathi FEFO rules automatically exclude it from new sales.
              </div>
            )}

            {(selectedBatch.status === 'critical' || selectedBatch.status === 'expiring_soon') && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                Prioritize selling this batch first ({formatDaysRemaining(selectedBatch.daysRemaining)}).
                Consider a shelf discount to recover the{' '}
                <span className="font-mono font-semibold">{formatINR(selectedBatch.stockValue)}</span>{' '}
                purchase cost.
              </div>
            )}

            <dl className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-4">
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd className="mt-1">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[selectedBatch.status].className}`}
                  >
                    {STATUS_BADGE_STYLES[selectedBatch.status].label}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Days remaining</dt>
                <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                  {selectedBatch.status === 'depleted'
                    ? 'Sold out'
                    : formatDaysRemaining(selectedBatch.daysRemaining)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Quantity remaining</dt>
                <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                  {formatQty(
                    selectedBatch.quantityRemaining,
                    selectedBatch.unit,
                    selectedBatch.isFractional
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Initial quantity</dt>
                <dd className="mt-1 font-mono text-slate-700 tabular-nums">
                  {formatQty(
                    selectedBatch.initialQuantity,
                    selectedBatch.unit,
                    selectedBatch.isFractional
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Expiry date (IST)</dt>
                <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                  {formatDateIST(selectedBatch.expiryDate)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Received date (IST)</dt>
                <dd className="mt-1 text-slate-700 tabular-nums">
                  {formatDateIST(selectedBatch.receivedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Unit purchase cost</dt>
                <dd className="mt-1 font-mono text-slate-900 tabular-nums">
                  {formatINR(selectedBatch.costPrice)} / {selectedBatch.unit}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Remaining stock value</dt>
                <dd className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                  {formatINR(selectedBatch.stockValue)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Supplier</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {selectedBatch.supplierName}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </Drawer>
    </div>
  );
}
