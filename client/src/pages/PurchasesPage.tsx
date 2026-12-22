import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { extractApiError } from '../api/client';
import { listProducts } from '../api/productApi';
import {
  cancelPurchase as cancelPurchaseApi,
  createPurchase,
  getPurchase,
  listPurchases,
} from '../api/purchaseApi';
import { listSuppliers } from '../api/supplierApi';
import { FormAlert } from '../components/auth/FormAlert';
import { PurchaseOrderForm } from '../components/purchases/PurchaseOrderForm';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { PaginationBar } from '../components/ui/PaginationBar';
import { useAuth } from '../context/AuthContext';
import type {
  Batch,
  PaginationMeta,
  Product,
  Purchase,
  PurchaseStatus,
  Supplier,
} from '../types';
import { formatDateIST, formatINR, formatQty, isWholeNumberUnit } from '../utils/format';

const PAGE_SIZE = 10;

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  limit: PAGE_SIZE,
  totalItems: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};

export function PurchasesPage() {
  const { user, shopId } = useAuth();
  const isOwner = user?.role === 'owner';
  const [searchParams, setSearchParams] = useSearchParams();
  const formRef = useRef<HTMLDivElement | null>(null);

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [statusFilter, setStatusFilter] = useState<'all' | PurchaseStatus>('all');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<Purchase | null>(null);
  const [selectedBatches, setSelectedBatches] = useState<Batch[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const loadReferenceData = useCallback(async () => {
    if (!shopId) return;
    try {
      const [supRes, prodRes] = await Promise.all([
        listSuppliers({ status: 'active', limit: 100, sort: 'name' }),
        listProducts({ status: 'active', limit: 100, sort: 'name' }),
      ]);
      setSuppliers(supRes.suppliers);
      setProducts(prodRes.products);
    } catch {
      // Non-blocking: form stays disabled until available
    }
  }, [shopId]);

  const loadPurchases = useCallback(async () => {
    if (!shopId) return;
    setLoadingList(true);
    setListError('');
    try {
      const res = await listPurchases({
        page,
        limit: PAGE_SIZE,
        supplierId: supplierFilter !== 'all' ? supplierFilter : undefined,
        status: statusFilter,
        sort: '-purchaseDate',
      });
      setPurchases(res.purchases);
      setPagination(res.pagination);
    } catch (error) {
      setListError(extractApiError(error, 'Could not load purchases.').message);
      setPurchases([]);
      setPagination(EMPTY_PAGINATION);
    } finally {
      setLoadingList(false);
    }
  }, [shopId, page, supplierFilter, statusFilter]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    loadPurchases();
  }, [loadPurchases]);

  useEffect(() => {
    setSelected(null);
    setSelectedBatches([]);
    setCancelError('');
  }, [shopId]);

  const openPurchaseDetail = async (purchase: Purchase) => {
    setSelected(purchase);
    setSelectedBatches([]);
    setCancelError('');
    setLoadingDetail(true);
    try {
      const detail = await getPurchase(purchase.id);
      setSelected(detail.purchase);
      setSelectedBatches(detail.batches);
    } catch (error) {
      setCancelError(
        extractApiError(error, 'Could not load purchase batch details.').message
      );
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSubmitPurchase = async (payload: {
    supplierId: string;
    invoiceNumber?: string;
    purchaseDate: string;
    notes?: string;
    items: Array<{
      productId: string;
      quantity: number;
      costPrice: number;
      batchNumber?: string;
      expiryDate?: string;
    }>;
  }) => {
    try {
      await createPurchase(payload);
      setPage(1);
      await Promise.all([loadPurchases(), loadReferenceData()]);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: extractApiError(error, 'Could not record purchase.').message,
      };
    }
  };

  const handleCancel = async (purchaseId: string) => {
    setCancelError('');
    setCancelling(true);
    try {
      const res = await cancelPurchaseApi(purchaseId);
      setSelected(res.purchase);
      setSelectedBatches([]);
      await Promise.all([loadPurchases(), loadReferenceData()]);
    } catch (error) {
      setCancelError(
        extractApiError(error, 'Purchase cancellation blocked.').message
      );
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
          Purchases
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Record multi-product supplier deliveries with purchase prices, batch expiry dates, and automatic stock updates.
        </p>
      </div>

      <div ref={formRef}>
        <PurchaseOrderForm
          suppliers={suppliers}
          products={products}
          onSubmitPurchase={handleSubmitPurchase}
        />
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Purchase history</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Click an invoice to inspect created batches and expiry dates
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              {(['all', 'received', 'cancelled'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    setStatusFilter(status);
                    setPage(1);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    statusFilter === status
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            <select
              id="supplier-filter"
              aria-label="Filter purchases by supplier"
              value={supplierFilter}
              onChange={(e) => {
                setSupplierFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none"
            >
              <option value="all">All suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loadingList ? (
          <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500">
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-[#0F766E]"
            />
            Loading purchases…
          </div>
        ) : listError ? (
          <div className="p-6">
            <FormAlert
              variant="error"
              message={listError}
              action={
                <button
                  type="button"
                  onClick={loadPurchases}
                  className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
                >
                  Retry
                </button>
              }
            />
          </div>
        ) : purchases.length === 0 ? (
          <EmptyState
            title="No purchases found"
            description="Record your first supplier delivery above, or adjust your filters."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-5 py-3 whitespace-nowrap">Invoice</th>
                    <th className="px-4 py-3 whitespace-nowrap">Supplier</th>
                    <th className="px-4 py-3 whitespace-nowrap">Date (IST)</th>
                    <th className="px-4 py-3 whitespace-nowrap">Batches</th>
                    <th className="px-4 py-3 whitespace-nowrap">Status</th>
                    <th className="px-5 py-3 text-right whitespace-nowrap">Total cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchases.map((purchase) => (
                    <tr key={purchase.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openPurchaseDetail(purchase)}
                          className="font-mono text-[13px] font-medium text-slate-900 hover:text-[#0F766E]"
                        >
                          {purchase.invoiceNumber || 'No invoice'}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">{purchase.supplierName}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 tabular-nums">
                        {formatDateIST(purchase.purchaseDate)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                        {purchase.items.map((i) => i.batchNumber).join(', ')}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium capitalize ${
                            purchase.status === 'received' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {purchase.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-medium whitespace-nowrap text-slate-900 tabular-nums">
                        {formatINR(purchase.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={pagination} onPageChange={setPage} />
          </>
        )}
      </section>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.invoiceNumber || 'Purchase details'}
        subtitle={
          selected
            ? `${selected.supplierName} · ${formatDateIST(selected.purchaseDate)}`
            : undefined
        }
        footer={
          selected && selected.status === 'received' ? (
            <div className="space-y-2">
              {cancelError && <FormAlert variant="error" message={cancelError} />}
              <button
                type="button"
                onClick={() => handleCancel(selected.id)}
                disabled={!isOwner || cancelling}
                className="h-9 w-full rounded-lg border border-red-200 bg-white text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {cancelling
                  ? 'Cancelling…'
                  : `Cancel purchase & remove batches${!isOwner ? ' (Owner only)' : ''}`}
              </button>
            </div>
          ) : undefined
        }
      >
        {selected && (
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <p
                  className={`mt-1 font-medium capitalize ${
                    selected.status === 'received' ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {selected.status}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total cost</p>
                <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                  {formatINR(selected.totalAmount)}
                </p>
              </div>
            </div>

            {selected.notes && (
              <p className="text-slate-600">
                <span className="font-medium text-slate-900">Notes:</span> {selected.notes}
              </p>
            )}

            <div>
              <h3 className="font-semibold text-slate-900">Purchased items</h3>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-200">
                {loadingDetail ? (
                  <p className="py-4 text-slate-500">Loading batches…</p>
                ) : (
                  selected.items.map((item, idx) => {
                    const batch = selectedBatches[idx];
                    return (
                      <div key={`${item.productId}-${idx}`} className="py-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium text-slate-900">{item.productName}</p>
                            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                              Batch {item.batchNumber}
                              <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                              {formatQty(item.quantity, item.unit, !isWholeNumberUnit(item.unit))} @{' '}
                              {formatINR(item.costPrice)}
                            </p>
                            {batch && (
                              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                                Remaining:{' '}
                                {formatQty(
                                  batch.quantityRemaining,
                                  item.unit,
                                  !isWholeNumberUnit(item.unit)
                                )}
                              </p>
                            )}
                            {item.expiryDate && (
                              <p className="mt-0.5 text-xs text-slate-500">
                                Expires {formatDateIST(item.expiryDate)}
                              </p>
                            )}
                          </div>
                          <span className="font-mono font-medium text-slate-900 tabular-nums">
                            {formatINR(item.lineTotal)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
