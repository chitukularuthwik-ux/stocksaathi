import { useMemo, useState } from 'react';
import { Pencil, Plus, Search, X } from 'lucide-react';
import { FormAlert } from '../components/auth/FormAlert';
import { ProductFormModal } from '../components/products/ProductFormModal';
import { ProductTable } from '../components/products/ProductTable';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { PaginationBar } from '../components/ui/PaginationBar';
import { useStore } from '../context/StoreContext';
import type { Product } from '../types';
import { formatDateIST, formatINR, formatQty } from '../utils/format';
import { daysUntilExpiry, getStockHealth } from '../utils/inventory';
import { PRODUCT_CATEGORIES, type ProductFormValues } from '../utils/productValidation';

type StockFilter = 'all' | 'low' | 'expiry_tracked';

const PAGE_SIZE = 6;

interface FeedbackBanner {
  variant: 'success' | 'error';
  message: string;
}

export function ProductsPage() {
  const { products, suppliers, addProduct, updateProduct, deleteProduct } = useStore();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [page, setPage] = useState(1);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [formModalState, setFormModalState] = useState<{
    open: boolean;
    mode: 'add' | 'edit';
    product: Product | null;
  }>({ open: false, mode: 'add', product: null });
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const supplierMap = useMemo(
    () => new Map(suppliers.map((s) => [s.id, s.name])),
    [suppliers]
  );

  const categories = useMemo(() => {
    const unique = new Set<string>(PRODUCT_CATEGORIES);
    for (const p of products) {
      if (p.category) unique.add(p.category);
    }
    return Array.from(unique);
  }, [products]);

  const existingSkus = useMemo(() => products.map((p) => p.sku), [products]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      if (categoryFilter !== 'all' && product.category !== categoryFilter) {
        return false;
      }
      if (stockFilter === 'low' && getStockHealth(product) === 'in_stock') {
        return false;
      }
      if (stockFilter === 'expiry_tracked' && !product.trackExpiry) {
        return false;
      }
      if (!query) return true;
      return (
        product.name.toLowerCase().includes(query) ||
        product.sku.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query)
      );
    });
  }, [products, search, categoryFilter, stockFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const hasActiveFilters =
    search.trim() !== '' || categoryFilter !== 'all' || stockFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('all');
    setStockFilter('all');
    setPage(1);
  };

  const openAddModal = () => {
    setFeedback(null);
    setFormModalState({ open: true, mode: 'add', product: null });
  };

  const openEditModal = (product: Product) => {
    setFeedback(null);
    setFormModalState({ open: true, mode: 'edit', product });
  };

  const closeFormModal = () => {
    setFormModalState((prev) => ({ ...prev, open: false }));
  };

  const handleFormSubmit = (values: ProductFormValues) => {
    const sell = Number(values.sellingPrice);
    const cost = Number(values.costPrice);
    const reorder = Number(values.reorderLevel);

    if (formModalState.mode === 'add') {
      const qty = values.openingQuantity.trim() ? Number(values.openingQuantity) : 0;
      const res = addProduct({
        name: values.name,
        sku: values.sku,
        category: values.category,
        unit: values.unit,
        trackExpiry: values.trackExpiry,
        sellingPrice: sell,
        costPrice: cost,
        reorderLevel: reorder,
        supplierId: values.supplierId || undefined,
        openingQuantity: qty,
        openingBatchNumber: values.openingBatchNumber,
        openingExpiryDate: values.openingExpiryDate || undefined,
      });

      if (!res.ok) return res;

      closeFormModal();
      setPage(1);
      setFeedback({
        variant: 'success',
        message: `Added "${values.name.trim()}" (${values.sku.trim().toUpperCase()}).`,
      });
      return res;
    }

    if (!formModalState.product) {
      return { ok: false, error: 'Product not selected for editing.' };
    }

    const res = updateProduct(formModalState.product.id, {
      name: values.name,
      sku: values.sku,
      category: values.category,
      unit: values.unit,
      trackExpiry: values.trackExpiry,
      sellingPrice: sell,
      costPrice: cost,
      reorderLevel: reorder,
      supplierId: values.supplierId || undefined,
    });

    if (!res.ok) return res;

    closeFormModal();
    setFeedback({
      variant: 'success',
      message: `Updated "${values.name.trim()}" (${values.sku.trim().toUpperCase()}).`,
    });
    return res;
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const targetName = deleteTarget.name;
    const targetId = deleteTarget.id;
    const res = deleteProduct(targetId);

    setDeleteTarget(null);

    if (!res.ok) {
      setFeedback({
        variant: 'error',
        message: res.error ?? 'Could not delete product.',
      });
      return;
    }

    if (selectedProduct?.id === targetId) {
      setSelectedProduct(null);
    }

    setFeedback({
      variant: 'success',
      message: `Deleted "${targetName}" from your catalog.`,
    });
  };

  const liveSelected = selectedProduct
    ? products.find((p) => p.id === selectedProduct.id) ?? null
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            Products
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage catalog SKUs, purchase and selling prices, reorder levels, and batch stock.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F766E] px-4 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
        >
          <Plus className="h-4 w-4" />
          Add Product
        </button>
      </div>

      {feedback && (
        <div className="relative">
          <FormAlert variant={feedback.variant} message={feedback.message} />
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="absolute top-2.5 right-2.5 rounded-md p-1 text-current opacity-60 transition-opacity hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-72">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, SKU, or category"
                aria-label="Search products"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#0F766E] focus:outline-none"
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['all', 'All'],
                  ['low', 'Low & Out'],
                  ['expiry_tracked', 'Expiry Tracked'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setStockFilter(key);
                    setPage(1);
                  }}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    stockFilter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-teal-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {paged.length === 0 ? (
          <EmptyState
            title="No matching products"
            description="Try adjusting your search or category filter, or add a new SKU to your catalog."
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openAddModal}
                  className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
                >
                  Add Product
                </button>
              )
            }
          />
        ) : (
          <>
            <ProductTable
              products={paged}
              onView={setSelectedProduct}
              onEdit={openEditModal}
              onDelete={(product) => {
                setFeedback(null);
                setDeleteTarget(product);
              }}
            />

            <PaginationBar
              pagination={{
                page: currentPage,
                limit: PAGE_SIZE,
                totalItems: filtered.length,
                totalPages,
                hasNextPage: currentPage < totalPages,
                hasPrevPage: currentPage > 1,
              }}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <Drawer
        open={Boolean(liveSelected)}
        onClose={() => setSelectedProduct(null)}
        title={liveSelected?.name ?? ''}
        subtitle={
          liveSelected ? `${liveSelected.sku} · ${liveSelected.category}` : undefined
        }
      >
        {liveSelected && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-5 text-sm">
              <div>
                <p className="text-xs text-slate-500">Current stock</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {formatQty(liveSelected.stockQuantity, liveSelected.unit, liveSelected.isFractional)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Reorder level</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {formatQty(liveSelected.reorderLevel, liveSelected.unit, liveSelected.isFractional)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Purchase / Selling</p>
                <p className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                  {formatINR(liveSelected.costPrice)} / {formatINR(liveSelected.sellingPrice)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Margin per {liveSelected.unit}</p>
                <p className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                  {formatINR(liveSelected.sellingPrice - liveSelected.costPrice)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Unit mode</p>
                <p className="mt-1 font-medium text-slate-900">
                  {liveSelected.isFractional
                    ? `Fractional (${liveSelected.unit})`
                    : `Whole (${liveSelected.unit})`}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Primary supplier</p>
                <p className="mt-1 font-medium text-slate-900">
                  {liveSelected.supplierId ? supplierMap.get(liveSelected.supplierId) ?? '—' : 'Unlinked'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => openEditModal(liveSelected)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Product
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(liveSelected)}
                className="inline-flex h-9 items-center rounded-lg border border-red-200 bg-white px-3.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
              >
                Delete
              </button>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Batches ({liveSelected.batches.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Sales deduct stock via FEFO / FIFO (earliest expiry first, then oldest received).
              </p>

              <div className="mt-4 divide-y divide-slate-100 border-t border-slate-200">
                {liveSelected.batches.length === 0 ? (
                  <p className="py-6 text-sm text-slate-500">No batches recorded yet.</p>
                ) : (
                  liveSelected.batches.map((batch) => {
                    const days = daysUntilExpiry(batch.expiryDate);
                    return (
                      <div key={batch.id} className="py-3.5 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium text-slate-900">
                            {batch.batchNumber}
                          </span>
                          <span className="font-mono font-medium text-slate-900 tabular-nums">
                            {formatQty(batch.quantityRemaining, liveSelected.unit, liveSelected.isFractional)} /{' '}
                            {batch.initialQuantity}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="tabular-nums">
                            Cost {formatINR(batch.costPrice)}
                            <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                            Rec {formatDateIST(batch.receivedAt)}
                          </span>
                          {batch.expiryDate && (
                            <span
                              className={`font-medium tabular-nums ${
                                days !== null && days < 0
                                  ? 'text-red-700'
                                  : days !== null && days <= 14
                                    ? 'text-amber-700'
                                    : 'text-slate-600'
                              }`}
                            >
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

      <ProductFormModal
        open={formModalState.open}
        mode={formModalState.mode}
        initialProduct={formModalState.product}
        suppliers={suppliers}
        existingSkus={existingSkus}
        onClose={closeFormModal}
        onSubmit={handleFormSubmit}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete product?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.name}" (${deleteTarget.sku}) from your local product catalog? Any remaining sample batches for this item will also be removed.`
            : ''
        }
        confirmLabel="Delete Product"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
