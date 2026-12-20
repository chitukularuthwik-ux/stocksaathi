import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PurchaseOrderForm } from '../components/purchases/PurchaseOrderForm';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { useStore } from '../context/StoreContext';
import type { Purchase, PurchaseStatus } from '../types';
import { formatDateIST, formatINR, formatQty } from '../utils/format';

export function PurchasesPage() {
  const { purchases, suppliers, products, user, recordPurchase, cancelPurchase } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const formRef = useRef<HTMLDivElement | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | PurchaseStatus>('all');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [selected, setSelected] = useState<Purchase | null>(null);
  const [cancelError, setCancelError] = useState('');

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const filtered = useMemo(() => {
    return purchases.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (supplierFilter !== 'all' && p.supplierId !== supplierFilter) return false;
      return true;
    });
  }, [purchases, statusFilter, supplierFilter]);

  const livePurchase = selected
    ? purchases.find((p) => p.id === selected.id) ?? null
    : null;

  const handleCancel = (purchaseId: string) => {
    setCancelError('');
    const res = cancelPurchase(purchaseId);
    if (!res.ok) {
      setCancelError(res.error ?? 'Purchase cancellation blocked.');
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
          onSubmitPurchase={recordPurchase}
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
                  onClick={() => setStatusFilter(status)}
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
              onChange={(e) => setSupplierFilter(e.target.value)}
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

        {filtered.length === 0 ? (
          <EmptyState
            title="No purchases found"
            description="Adjust the status or supplier filter, or submit a new purchase order above."
          />
        ) : (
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
                {filtered.map((purchase) => (
                  <tr key={purchase.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setCancelError('');
                          setSelected(purchase);
                        }}
                        className="font-mono text-[13px] font-medium text-slate-900 hover:text-[#0F766E]"
                      >
                        {purchase.invoiceNumber ?? 'No invoice'}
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
        )}
      </section>

      <Drawer
        open={Boolean(livePurchase)}
        onClose={() => setSelected(null)}
        title={livePurchase?.invoiceNumber ?? 'Purchase details'}
        subtitle={
          livePurchase
            ? `${livePurchase.supplierName} · ${formatDateIST(livePurchase.purchaseDate)}`
            : undefined
        }
        footer={
          livePurchase && livePurchase.status === 'received' ? (
            <div className="space-y-2">
              {cancelError && (
                <p role="alert" className="text-xs text-red-700">
                  {cancelError}
                </p>
              )}
              <button
                type="button"
                onClick={() => handleCancel(livePurchase.id)}
                disabled={user.role !== 'owner'}
                className="h-9 w-full rounded-lg border border-red-200 bg-white text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel purchase &amp; remove batches
                {user.role !== 'owner' ? ' (Owner only)' : ''}
              </button>
            </div>
          ) : undefined
        }
      >
        {livePurchase && (
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <p
                  className={`mt-1 font-medium capitalize ${
                    livePurchase.status === 'received' ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {livePurchase.status}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total cost</p>
                <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                  {formatINR(livePurchase.totalAmount)}
                </p>
              </div>
            </div>

            {livePurchase.notes && (
              <p className="text-slate-600">
                <span className="font-medium text-slate-900">Notes:</span> {livePurchase.notes}
              </p>
            )}

            <div>
              <h3 className="font-semibold text-slate-900">Created batches</h3>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-200">
                {livePurchase.items.map((item) => (
                  <div key={`${item.productId}-${item.batchNumber}`} className="py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-900">{item.productName}</p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          Batch {item.batchNumber}
                          <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                          {formatQty(item.quantity, item.unit)} @ {formatINR(item.costPrice)}
                        </p>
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
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
