import { useMemo, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { PaginationBar } from '../components/ui/PaginationBar';
import { useStore } from '../context/StoreContext';
import type { Product, UnitType } from '../types';
import { formatDateIST, formatINR, formatQty, isWholeNumberUnit } from '../utils/format';
import { daysUntilExpiry, getStockHealth } from '../utils/inventory';

type StockFilter = 'all' | 'low' | 'expiry_tracked';
const CATEGORIES = ['Grains & Staples', 'Pulses & Lentils', 'Dairy & Bakery', 'Oils & Ghee', 'Beverages', 'Household Care', 'Snacks & Packaged'];
const UNITS: UnitType[] = ['pcs', 'pack', 'dozen', 'box', 'kg', 'litre', 'gm'];
const PAGE_SIZE = 6;

export function ProductsPage() {
  const { products, suppliers, addProduct } = useStore();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');
  const [page, setPage] = useState(1);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [unit, setUnit] = useState<UnitType>('pcs');
  const [trackExpiry, setTrackExpiry] = useState(false);
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [reorderLevel, setReorderLevel] = useState('10');
  const [supplierId, setSupplierId] = useState('');
  const [openingQty, setOpeningQty] = useState('');
  const [openingBatchNumber, setOpeningBatchNumber] = useState('');
  const [openingExpiryDate, setOpeningExpiryDate] = useState('');
  const [formError, setFormError] = useState('');

  const supplierMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name])), [suppliers]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      if (filter === 'low' && getStockHealth(product) === 'in_stock') return false;
      if (filter === 'expiry_tracked' && !product.trackExpiry) return false;
      if (!query) return true;
      return (
        product.name.toLowerCase().includes(query) ||
        product.sku.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query)
      );
    });
  }, [products, search, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const resetForm = () => {
    setName(''); setSku(''); setCategory(CATEGORIES[0]); setUnit('pcs'); setTrackExpiry(false);
    setSellingPrice(''); setCostPrice(''); setReorderLevel('10'); setSupplierId('');
    setOpeningQty(''); setOpeningBatchNumber(''); setOpeningExpiryDate(''); setFormError('');
  };

  const handleAddSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    const sell = Number(sellingPrice);
    const cost = Number(costPrice);
    const reorder = Number(reorderLevel);
    const qty = openingQty ? Number(openingQty) : 0;

    if (!Number.isFinite(sell) || sell <= 0 || !Number.isFinite(cost) || cost <= 0) {
      setFormError('Selling price and cost price must be positive amounts.');
      return;
    }
    if (qty > 0 && isWholeNumberUnit(unit) && !Number.isInteger(qty)) {
      setFormError(`Quantity for ${unit} must be a whole number.`);
      return;
    }
    const res = addProduct({
      name, sku, category, unit, trackExpiry, sellingPrice: sell, costPrice: cost,
      reorderLevel: Number.isFinite(reorder) ? reorder : 0, supplierId: supplierId || undefined,
      openingQuantity: qty, openingBatchNumber, openingExpiryDate: openingExpiryDate || undefined,
    });
    if (!res.ok) {
      setFormError(res.error ?? 'Could not add product.');
      return;
    }
    resetForm();
    setAddOpen(false);
    setPage(1);
  };

  const liveSelected = selectedProduct ? products.find((p) => p.id === selectedProduct.id) ?? null : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Products &amp; Batches</h1>
          <p className="mt-1 text-sm text-slate-500">Track SKUs, whole or fractional units, expiry flags, and batch-level stock.</p>
        </div>
        <button
          type="button"
          onClick={() => { resetForm(); setAddOpen(true); }}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Add Product
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search name, SKU, or category"
              aria-label="Search products"
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="inline-flex self-start rounded-lg bg-slate-100 p-1 sm:self-auto">
            {([['all', 'All'], ['low', 'Low & Out'], ['expiry_tracked', 'Expiry Tracked']] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => { setFilter(key); setPage(1); }}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${filter === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {paged.length === 0 ? (
          <EmptyState
            title="No matching products"
            description="Try adjusting your search or filter criteria, or add a new SKU to your inventory."
            action={
              <button type="button" onClick={() => { setSearch(''); setFilter('all'); }} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Reset filters
              </button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-5 py-3">Product</th>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-right">Cost</th>
                    <th className="px-4 py-3 text-right">Selling</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Batches</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paged.map((product) => {
                    const health = getStockHealth(product);
                    const activeBatches = product.batches.filter((b) => b.quantityRemaining > 0).length;
                    return (
                      <tr key={product.id} className="transition-colors hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <button type="button" onClick={() => setSelectedProduct(product)} className="text-left font-medium text-slate-900 hover:text-[#0F766E]">
                            {product.name}
                          </button>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {product.category}
                            <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                            {product.trackExpiry ? 'Expiry tracked' : 'No expiry'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[13px] text-slate-600">{product.sku}</td>
                        <td className="px-4 py-3.5 text-right font-mono font-medium text-slate-900 tabular-nums">{formatQty(product.stockQuantity, product.unit, product.isFractional)}</td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-600 tabular-nums">{formatINR(product.costPrice)}</td>
                        <td className="px-4 py-3.5 text-right font-mono font-medium text-slate-900 tabular-nums">{formatINR(product.sellingPrice)}</td>
                        <td className="px-4 py-3.5">
                          <span className={`text-xs font-medium ${health === 'in_stock' ? 'text-emerald-700' : health === 'low_stock' ? 'text-amber-700' : 'text-red-700'}`}>
                            {health === 'in_stock' ? 'In stock' : health === 'low_stock' ? 'Low stock' : 'Out of stock'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button type="button" onClick={() => setSelectedProduct(product)} className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] tabular-nums">
                            {activeBatches} active
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              pagination={{ page: currentPage, limit: PAGE_SIZE, totalItems: filtered.length, totalPages, hasNextPage: currentPage < totalPages, hasPrevPage: currentPage > 1 }}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <Drawer open={Boolean(liveSelected)} onClose={() => setSelectedProduct(null)} title={liveSelected?.name ?? ''} subtitle={liveSelected ? `${liveSelected.sku} · ${liveSelected.category}` : undefined}>
        {liveSelected && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-5 text-sm">
              <div><p className="text-xs text-slate-500">Current stock</p><p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">{formatQty(liveSelected.stockQuantity, liveSelected.unit, liveSelected.isFractional)}</p></div>
              <div><p className="text-xs text-slate-500">Margin per {liveSelected.unit}</p><p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">{formatINR(liveSelected.sellingPrice - liveSelected.costPrice)}</p></div>
              <div><p className="text-xs text-slate-500">Unit mode</p><p className="mt-1 font-medium text-slate-900">{liveSelected.isFractional ? `Fractional (${liveSelected.unit})` : `Whole (${liveSelected.unit})`}</p></div>
              <div><p className="text-xs text-slate-500">Primary supplier</p><p className="mt-1 font-medium text-slate-900">{liveSelected.supplierId ? supplierMap.get(liveSelected.supplierId) ?? '—' : 'Unlinked'}</p></div>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Batches ({liveSelected.batches.length})</h3>
              <p className="mt-0.5 text-xs text-slate-500">Sales deduct stock via FEFO / FIFO (earliest expiry first, then oldest received).</p>
              <div className="mt-4 divide-y divide-slate-100 border-t border-slate-200">
                {liveSelected.batches.length === 0 ? (
                  <p className="py-6 text-sm text-slate-500">No batches recorded yet.</p>
                ) : (
                  liveSelected.batches.map((batch) => {
                    const days = daysUntilExpiry(batch.expiryDate);
                    return (
                      <div key={batch.id} className="py-3.5 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium text-slate-900">{batch.batchNumber}</span>
                          <span className="font-mono font-medium text-slate-900 tabular-nums">{formatQty(batch.quantityRemaining, liveSelected.unit, liveSelected.isFractional)} / {batch.initialQuantity}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="tabular-nums">Cost {formatINR(batch.costPrice)} · Rec {formatDateIST(batch.receivedAt)}</span>
                          {batch.expiryDate && (
                            <span className={`tabular-nums font-medium ${days !== null && days < 0 ? 'text-red-700' : days !== null && days <= 14 ? 'text-amber-700' : 'text-slate-600'}`}>
                              Exp {formatDateIST(batch.expiryDate)}
                            </span>
                          )}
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

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Product" description="Create a new SKU locally. Ready to connect to POST /api/products.">
        <form onSubmit={handleAddSubmit} className="space-y-4">
          {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{formError}</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className="text-xs font-medium text-slate-700">Product name *</span><input required type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Fortune Mustard Oil (1 L)" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">SKU *</span><input required type="text" value={sku} onChange={(e) => setSku(e.target.value)} placeholder="OIL-MST-01" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Category</span><select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0F766E] focus:outline-none">{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Unit</span><select value={unit} onChange={(e) => setUnit(e.target.value as UnitType)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0F766E] focus:outline-none">{UNITS.map((u) => <option key={u} value={u}>{u} ({isWholeNumberUnit(u) ? 'whole' : 'fractional'})</option>)}</select></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Supplier</span><select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0F766E] focus:outline-none"><option value="">Unlinked</option>{suppliers.filter((s) => s.isActive).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Cost price (INR) *</span><input required min="0.01" step="0.01" type="number" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Selling price (INR) *</span><input required min="0.01" step="0.01" type="number" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Reorder threshold</span><input min="0" step={isWholeNumberUnit(unit) ? '1' : '0.1'} type="number" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Opening stock (optional)</span><input min="0" step={isWholeNumberUnit(unit) ? '1' : '0.001'} type="number" value={openingQty} onChange={(e) => setOpeningQty(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
          </div>
          <label className="flex items-center gap-2.5 pt-1 text-sm text-slate-700">
            <input type="checkbox" checked={trackExpiry} onChange={(e) => setTrackExpiry(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-[#0F766E]" />
            Track expiry dates on batches
          </label>
          {Number(openingQty) > 0 && (
            <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
              <label className="block"><span className="text-xs font-medium text-slate-700">Opening batch number</span><input type="text" value={openingBatchNumber} onChange={(e) => setOpeningBatchNumber(e.target.value)} placeholder="OPN-2612" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
              {trackExpiry && <label className="block"><span className="text-xs font-medium text-slate-700">Expiry date *</span><input required type="date" value={openingExpiryDate} onChange={(e) => setOpeningExpiryDate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>}
            </div>
          )}
          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button type="button" onClick={() => setAddOpen(false)} className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" className="h-10 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white hover:bg-[#115E59]">Save Product</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
