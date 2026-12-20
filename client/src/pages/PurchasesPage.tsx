import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { useStore } from '../context/StoreContext';
import type { Purchase, PurchaseStatus } from '../types';
import { formatDateIST, formatINR, formatQty, todayInIST } from '../utils/format';

export function PurchasesPage() {
  const { purchases, suppliers, products, user, recordPurchase, cancelPurchase } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState<'all' | PurchaseStatus>('all');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [selected, setSelected] = useState<Purchase | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const activeSuppliers = suppliers.filter((s) => s.isActive);
  const [supplierId, setSupplierId] = useState(activeSuppliers[0]?.id ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayInIST());
  const [productId, setProductId] = useState(products[0]?.id ?? '');
  const [quantity, setQuantity] = useState('10');
  const [costPrice, setCostPrice] = useState(String(products[0]?.costPrice ?? 0));
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setNewOpen(true);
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

  const selectedProduct = products.find((p) => p.id === productId);
  const livePurchase = selected ? purchases.find((p) => p.id === selected.id) ?? null : null;

  const handleRecord = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!selectedProduct) { setFormError('Select a product.'); return; }
    const res = recordPurchase({
      supplierId, invoiceNumber, purchaseDate, notes,
      items: [{ productId: selectedProduct.id, quantity: Number(quantity), costPrice: Number(costPrice), batchNumber, expiryDate: expiryDate || undefined }],
    });
    if (!res.ok) { setFormError(res.error ?? 'Could not record purchase.'); return; }
    setInvoiceNumber(''); setBatchNumber(''); setExpiryDate(''); setNotes(''); setNewOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Purchases</h1>
          <p className="mt-1 text-sm text-slate-500">Log supplier deliveries, create new inventory batches, and guard cancellations.</p>
        </div>
        <button type="button" onClick={() => { setFormError(''); setNewOpen(true); }} className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800">
          <Plus className="h-4 w-4" />
          New Purchase
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {(['all', 'received', 'cancelled'] as const).map((status) => (
              <button key={status} type="button" onClick={() => setStatusFilter(status)} className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${statusFilter === status ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>
                {status}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="supplier-filter" className="text-xs text-slate-500">Supplier</label>
            <select id="supplier-filter" value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none">
              <option value="all">All suppliers</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState title="No purchases found" description="Adjust the status or supplier filter, or record a new delivery." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Date (IST)</th>
                  <th className="px-4 py-3">Batches</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Total cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((purchase) => (
                  <tr key={purchase.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-5 py-3.5"><button type="button" onClick={() => { setCancelError(''); setSelected(purchase); }} className="font-mono text-[13px] font-medium text-slate-900 hover:text-[#0F766E]">{purchase.invoiceNumber ?? 'No invoice'}</button></td>
                    <td className="px-4 py-3.5 text-slate-700">{purchase.supplierName}</td>
                    <td className="px-4 py-3.5 text-slate-600 tabular-nums">{formatDateIST(purchase.purchaseDate)}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600">{purchase.items.map((i) => i.batchNumber).join(', ')}</td>
                    <td className="px-4 py-3.5"><span className={`text-xs font-medium capitalize ${purchase.status === 'received' ? 'text-emerald-700' : 'text-red-700'}`}>{purchase.status}</span></td>
                    <td className="px-5 py-3.5 text-right font-mono font-medium text-slate-900 tabular-nums">{formatINR(purchase.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Drawer
        open={Boolean(livePurchase)}
        onClose={() => setSelected(null)}
        title={livePurchase?.invoiceNumber ?? 'Purchase details'}
        subtitle={livePurchase ? `${livePurchase.supplierName} · ${formatDateIST(livePurchase.purchaseDate)}` : undefined}
        footer={
          livePurchase && livePurchase.status === 'received' ? (
            <div className="space-y-2">
              {cancelError && <p role="alert" className="text-xs text-red-700">{cancelError}</p>}
              <button
                type="button"
                onClick={() => {
                  const res = cancelPurchase(livePurchase.id);
                  if (!res.ok) setCancelError(res.error ?? 'Purchase cancellation blocked.');
                }}
                disabled={user.role !== 'owner'}
                className="h-9 w-full rounded-lg border border-red-200 bg-white text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel purchase &amp; remove batches{user.role !== 'owner' ? ' (Owner only)' : ''}
              </button>
            </div>
          ) : undefined
        }
      >
        {livePurchase && (
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-4">
              <div><p className="text-xs text-slate-500">Status</p><p className={`mt-1 font-medium capitalize ${livePurchase.status === 'received' ? 'text-emerald-700' : 'text-red-700'}`}>{livePurchase.status}</p></div>
              <div><p className="text-xs text-slate-500">Total cost</p><p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">{formatINR(livePurchase.totalAmount)}</p></div>
            </div>
            {livePurchase.notes && <p className="text-slate-600"><span className="font-medium text-slate-900">Notes:</span> {livePurchase.notes}</p>}
            <div>
              <h3 className="font-semibold text-slate-900">Created batches</h3>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-200">
                {livePurchase.items.map((item) => (
                  <div key={`${item.productId}-${item.batchNumber}`} className="py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-900">{item.productName}</p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">Batch {item.batchNumber} · {formatQty(item.quantity, item.unit)} @ {formatINR(item.costPrice)}</p>
                        {item.expiryDate && <p className="mt-0.5 text-xs text-slate-500">Expires {formatDateIST(item.expiryDate)}</p>}
                      </div>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">{formatINR(item.lineTotal)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="New Purchase" description="Creates linked inventory batches and checks duplicate invoice numbers per supplier.">
        <form onSubmit={handleRecord} className="space-y-4">
          {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{formError}</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block"><span className="text-xs font-medium text-slate-700">Supplier *</span><select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0F766E] focus:outline-none">{activeSuppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Supplier invoice #</span><input type="text" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="e.g., DAD-1955" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block sm:col-span-2"><span className="text-xs font-medium text-slate-700">Product *</span><select value={productId} onChange={(e) => { const id = e.target.value; setProductId(id); const prod = products.find((p) => p.id === id); if (prod) setCostPrice(String(prod.costPrice)); }} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0F766E] focus:outline-none">{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit}{p.trackExpiry ? ', expiry tracked' : ''})</option>)}</select></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Quantity ({selectedProduct?.unit ?? 'unit'}) *</span><input required min="0.001" step={selectedProduct?.isFractional ? '0.1' : '1'} type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Unit cost (INR) *</span><input required min="0.01" step="0.01" type="number" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Batch number</span><input type="text" value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} placeholder="B-2612-NEW" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Purchase date (IST)</span><input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            {selectedProduct?.trackExpiry && <label className="block sm:col-span-2"><span className="text-xs font-medium text-slate-700">Expiry date *</span><input required type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>}
            <label className="block sm:col-span-2"><span className="text-xs font-medium text-slate-700">Notes (optional)</span><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button type="button" onClick={() => setNewOpen(false)} className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" className="h-10 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white hover:bg-[#115E59]">Save Purchase</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
