import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { useStore } from '../context/StoreContext';
import type { PaymentMethod, Sale, SaleStatus } from '../types';
import { formatDateIST, formatINR, formatQty } from '../utils/format';

export function SalesPage() {
  const { sales, products, user, recordSale, cancelSale } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SaleStatus>('all');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const [productId, setProductId] = useState(products[0]?.id ?? '');
  const [quantity, setQuantity] = useState('1');
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setNewOpen(true);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const filtered = useMemo(() => {
    return sales.filter((s) => {
      if (paymentFilter !== 'all' && s.paymentMethod !== paymentFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      return true;
    });
  }, [sales, paymentFilter, statusFilter]);

  const summary = useMemo(() => {
    const active = filtered.filter((s) => s.status === 'completed');
    return {
      count: active.length,
      revenue: active.reduce((sum, s) => sum + s.totalAmount, 0),
      profit: active.reduce((sum, s) => sum + s.estimatedGrossProfit, 0),
    };
  }, [filtered]);

  const selectedProduct = products.find((p) => p.id === productId);
  const liveSale = selectedSale ? sales.find((s) => s.id === selectedSale.id) ?? null : null;

  const handleRecordSale = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!selectedProduct) { setFormError('Select a product.'); return; }
    const res = recordSale({
      items: [{ productId: selectedProduct.id, quantity: Number(quantity), unitPrice: selectedProduct.sellingPrice }],
      discount: Number(discount) || 0,
      paymentMethod,
    });
    if (!res.ok) { setFormError(res.error ?? 'Unable to record sale.'); return; }
    setQuantity('1');
    setDiscount('0');
    setNewOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sales</h1>
          <p className="mt-1 text-sm text-slate-500">Inspect completed invoices, FEFO/FIFO batch allocations, and IST gross profit.</p>
        </div>
        <button type="button" onClick={() => { setFormError(''); setNewOpen(true); }} className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800">
          <Plus className="h-4 w-4" />
          Record Sale
        </button>
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-3">
        <div className="border-b border-slate-200 px-5 py-4 sm:border-r sm:border-b-0">
          <p className="text-xs text-slate-500">Completed invoices (filtered)</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">{summary.count}</p>
        </div>
        <div className="border-b border-slate-200 px-5 py-4 sm:border-r sm:border-b-0">
          <p className="text-xs text-slate-500">Net revenue</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">{formatINR(summary.revenue)}</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">Estimated gross profit</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">{formatINR(summary.profit)}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {(['all', 'completed', 'cancelled'] as const).map((status) => (
              <button key={status} type="button" onClick={() => setStatusFilter(status)} className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${statusFilter === status ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>
                {status}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor="payment-filter" className="text-xs text-slate-500">Payment</label>
            <select id="payment-filter" value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentMethod)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none">
              <option value="all">All methods</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState title="No sales match these filters" description="Switch status or payment method filters to see other invoices." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-4 py-3">Date (IST)</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Est. profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((sale) => (
                  <tr key={sale.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-5 py-3.5"><button type="button" onClick={() => { setCancelError(''); setSelectedSale(sale); }} className="font-mono text-[13px] font-medium text-slate-900 hover:text-[#0F766E]">{sale.invoiceNumber}</button></td>
                    <td className="px-4 py-3.5 text-slate-600 tabular-nums">{formatDateIST(sale.soldAt, true)}</td>
                    <td className="px-4 py-3.5 text-slate-600 tabular-nums">{sale.items.length} {sale.items.length === 1 ? 'item' : 'items'}</td>
                    <td className="px-4 py-3.5 text-xs uppercase tracking-wide text-slate-600">{sale.paymentMethod}</td>
                    <td className="px-4 py-3.5"><span className={`text-xs font-medium capitalize ${sale.status === 'completed' ? 'text-emerald-700' : 'text-red-700'}`}>{sale.status}</span></td>
                    <td className="px-4 py-3.5 text-right font-mono font-medium text-slate-900 tabular-nums">{formatINR(sale.totalAmount)}</td>
                    <td className="px-5 py-3.5 text-right font-mono text-slate-600 tabular-nums">{sale.status === 'completed' ? formatINR(sale.estimatedGrossProfit) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Drawer
        open={Boolean(liveSale)}
        onClose={() => setSelectedSale(null)}
        title={liveSale?.invoiceNumber ?? ''}
        subtitle={liveSale ? `${formatDateIST(liveSale.soldAt, true)} · ${liveSale.paymentMethod.toUpperCase()}` : undefined}
        footer={
          liveSale && liveSale.status === 'completed' ? (
            <div className="space-y-2">
              {cancelError && <p className="text-xs text-red-700">{cancelError}</p>}
              <button
                type="button"
                onClick={() => {
                  const res = cancelSale(liveSale.id);
                  if (!res.ok) setCancelError(res.error ?? 'Could not cancel sale.');
                }}
                disabled={user.role !== 'owner'}
                className="h-9 w-full rounded-lg border border-red-200 bg-white text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel sale &amp; restore batches{user.role !== 'owner' ? ' (Owner only)' : ''}
              </button>
            </div>
          ) : undefined
        }
      >
        {liveSale && (
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-4">
              <div><p className="text-xs text-slate-500">Status</p><p className={`mt-1 font-medium capitalize ${liveSale.status === 'completed' ? 'text-emerald-700' : 'text-red-700'}`}>{liveSale.status}</p></div>
              <div><p className="text-xs text-slate-500">Recorded by</p><p className="mt-1 font-medium text-slate-900">{liveSale.recordedBy}</p></div>
              <div><p className="text-xs text-slate-500">Total amount</p><p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">{formatINR(liveSale.totalAmount)}</p></div>
              <div><p className="text-xs text-slate-500">Est. gross profit</p><p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">{formatINR(liveSale.estimatedGrossProfit)}</p></div>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Line items &amp; FEFO allocations</h3>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-200">
                {liveSale.items.map((item) => (
                  <div key={`${item.productId}-${item.lineTotal}`} className="py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-900">{item.productName}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{formatQty(item.quantity, item.unit)} × {formatINR(item.unitPrice)}</p>
                      </div>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">{formatINR(item.lineTotal)}</span>
                    </div>
                    <div className="mt-2 space-y-1 text-xs text-slate-500">
                      {item.allocations.map((alloc) => (
                        <p key={alloc.batchId} className="font-mono tabular-nums">Batch {alloc.batchNumber}: {alloc.quantity} {item.unit} @ {formatINR(alloc.unitCost)}</p>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Record Sale" description="Tests local FEFO batch deduction and profit calculation before connecting POST /api/sales." size="md">
        <form onSubmit={handleRecordSale} className="space-y-4">
          {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{formError}</p>}
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Product *</span>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0F766E] focus:outline-none">
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({formatQty(p.stockQuantity, p.unit, p.isFractional)} available) — {formatINR(p.sellingPrice)}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label className="block"><span className="text-xs font-medium text-slate-700">Quantity ({selectedProduct?.unit ?? 'unit'}) *</span><input required min="0.001" step={selectedProduct?.isFractional ? '0.1' : '1'} type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Discount (INR)</span><input min="0" step="1" type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
          </div>
          <fieldset>
            <legend className="text-xs font-medium text-slate-700">Payment method</legend>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(['upi', 'cash', 'card'] as const).map((method) => (
                <button key={method} type="button" onClick={() => setPaymentMethod(method)} className={`h-9 rounded-lg border text-xs font-medium uppercase transition-colors ${paymentMethod === method ? 'border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>{method}</button>
              ))}
            </div>
          </fieldset>
          {selectedProduct && (
            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
              <span className="text-slate-500">Estimated total</span>
              <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">{formatINR(Math.max(0, Number(quantity || 0) * selectedProduct.sellingPrice - Number(discount || 0)))}</span>
            </div>
          )}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={() => setNewOpen(false)} className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" className="h-10 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white hover:bg-[#115E59]">Complete Sale</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
