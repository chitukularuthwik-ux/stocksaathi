import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, RotateCcw, Search, X } from 'lucide-react';
import { extractApiError } from '../api/client';
import {
  addProductBatch,
  createProduct,
  deleteProduct as deleteProductApi,
  getProduct,
  listProductCategories,
  listProducts,
  restoreProduct as restoreProductApi,
  updateProduct as updateProductApi,
  type ProductInventory,
} from '../api/productApi';
import { FormAlert } from '../components/auth/FormAlert';
import { ProductFormModal } from '../components/products/ProductFormModal';
import { ProductTable } from '../components/products/ProductTable';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { PaginationBar } from '../components/ui/PaginationBar';
import { useAuth } from '../context/AuthContext';
import type { PaginationMeta, Product } from '../types';
import { formatDateIST, formatINR, formatQty, isWholeNumberUnit, todayInIST } from '../utils/format';
import { daysUntilExpiry } from '../utils/inventory';
import {
  PRODUCT_CATEGORIES,
  type ProductFormValues,
} from '../utils/productValidation';

type StatusFilter = 'active' | 'archived' | 'all';
type StockFilter = 'all' | 'low';

const PAGE_SIZE = 10;

interface FeedbackBanner {
  variant: 'success' | 'error';
  message: string;
}

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  limit: PAGE_SIZE,
  totalItems: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};

export function ProductsPage() {
  const { user, shopId } = useAuth();
  const isOwner = user?.role === 'owner';

  const [products, setProducts] = useState<Product[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [serverCategories, setServerCategories] = useState<string[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [page, setPage] = useState(1);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedInventory, setSelectedInventory] = useState<ProductInventory | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [batchFormOpen, setBatchFormOpen] = useState(false);
  const [batchQty, setBatchQty] = useState('');
  const [batchCost, setBatchCost] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [batchExpiry, setBatchExpiry] = useState('');
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchError, setBatchError] = useState('');

  const [formModalState, setFormModalState] = useState<{
    open: boolean;
    mode: 'add' | 'edit';
    product: Product | null;
  }>({ open: false, mode: 'add', product: null });
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  // Debounce search so we don't fire an API request on every keystroke
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadCategories = useCallback(async () => {
    if (!shopId) return;
    try {
      const cats = await listProductCategories();
      setServerCategories(cats);
    } catch {
      // Non-blocking: starter categories remain available
    }
  }, [shopId]);

  const loadProducts = useCallback(async () => {
    if (!shopId) return;
    setLoadingList(true);
    setListError('');
    try {
      const res = await listProducts({
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        lowStock: stockFilter === 'low' ? true : undefined,
        status: statusFilter,
        sort: 'name',
      });
      setProducts(res.products);
      setPagination(res.pagination);
    } catch (error) {
      const err = extractApiError(error, 'Could not load products.');
      setListError(err.message);
      setProducts([]);
      setPagination(EMPTY_PAGINATION);
    } finally {
      setLoadingList(false);
    }
  }, [shopId, page, debouncedSearch, categoryFilter, stockFilter, statusFilter]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  // Reset local drawer state whenever the active shop changes
  useEffect(() => {
    setSelectedProduct(null);
    setSelectedInventory(null);
    setFeedback(null);
  }, [shopId]);

  const loadProductDetail = useCallback(async (product: Product) => {
    setSelectedProduct(product);
    setSelectedInventory(null);
    setDetailError('');
    setBatchFormOpen(false);
    setBatchError('');
    setLoadingDetail(true);
    try {
      const detail = await getProduct(product.id);
      setSelectedProduct(detail.product);
      setSelectedInventory(detail.inventory);
    } catch (error) {
      setDetailError(extractApiError(error, 'Could not load batch details.').message);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const categories = useMemo(() => {
    const unique = new Set<string>(PRODUCT_CATEGORIES);
    for (const c of serverCategories) {
      if (c) unique.add(c);
    }
    return Array.from(unique);
  }, [serverCategories]);

  const existingSkus = useMemo(
    () => products.map((p) => p.sku).filter(Boolean),
    [products]
  );

  const hasActiveFilters =
    searchInput.trim() !== '' ||
    categoryFilter !== 'all' ||
    stockFilter !== 'all' ||
    statusFilter !== 'active';

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setCategoryFilter('all');
    setStockFilter('all');
    setStatusFilter('active');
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

  const handleFormSubmit = async (values: ProductFormValues) => {
    const sell = Number(values.sellingPrice);
    const cost = values.costPrice.trim() === '' ? 0 : Number(values.costPrice);
    const reorder = values.reorderLevel.trim() === '' ? 0 : Number(values.reorderLevel);

    try {
      if (formModalState.mode === 'add') {
        const openingQty = values.openingQuantity.trim() ? Number(values.openingQuantity) : 0;
        const created = await createProduct({
          name: values.name.trim(),
          sku: values.sku.trim() || undefined,
          barcode: values.barcode?.trim() || undefined,
          category: values.category.trim() || undefined,
          unit: values.unit,
          sellingPrice: sell,
          costPrice: cost,
          reorderLevel: reorder,
          trackExpiry: values.trackExpiry,
          ...(openingQty > 0
            ? {
                openingStock: {
                  quantity: openingQty,
                  costPrice: cost,
                  batchNumber: values.openingBatchNumber.trim() || undefined,
                  expiryDate: values.openingExpiryDate || undefined,
                },
              }
            : {}),
        });

        closeFormModal();
        setPage(1);
        setFeedback({
          variant: 'success',
          message: `Added "${created.product.name}".`,
        });
        await Promise.all([loadProducts(), loadCategories()]);
        return { ok: true };
      }

      if (!formModalState.product) {
        return { ok: false, error: 'Product not selected for editing.' };
      }

      const updated = await updateProductApi(formModalState.product.id, {
        name: values.name.trim(),
        sku: values.sku.trim() || null,
        barcode: values.barcode?.trim() || null,
        category: values.category.trim(),
        unit: values.unit,
        sellingPrice: sell,
        costPrice: cost,
        reorderLevel: reorder,
        trackExpiry: values.trackExpiry,
      });

      closeFormModal();
      setFeedback({
        variant: 'success',
        message: `Updated "${updated.name}".`,
      });
      await Promise.all([loadProducts(), loadCategories()]);
      if (selectedProduct?.id === updated.id) {
        await loadProductDetail(updated);
      }
      return { ok: true };
    } catch (error) {
      const apiErr = extractApiError(error, 'Could not save product.');
      return {
        ok: false,
        error: apiErr.message,
        fieldErrors: apiErr.fieldErrors,
      };
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      const res = await deleteProductApi(target.id);
      setDeleteTarget(null);
      if (selectedProduct?.id === target.id) {
        setSelectedProduct(null);
        setSelectedInventory(null);
      }
      setFeedback({ variant: 'success', message: res.message });
      await Promise.all([loadProducts(), loadCategories()]);
    } catch (error) {
      setDeleteTarget(null);
      setFeedback({
        variant: 'error',
        message: extractApiError(error, 'Could not delete product.').message,
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleRestore = async (product: Product) => {
    setFeedback(null);
    try {
      const restored = await restoreProductApi(product.id);
      setFeedback({
        variant: 'success',
        message: `Restored "${restored.name}".`,
      });
      await Promise.all([loadProducts(), loadCategories()]);
      if (selectedProduct?.id === restored.id) {
        await loadProductDetail(restored);
      }
    } catch (error) {
      setFeedback({
        variant: 'error',
        message: extractApiError(error, 'Could not restore product.').message,
      });
    }
  };

  const handleAddBatch = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedProduct) return;
    setBatchError('');

    const qty = Number(batchQty);
    if (!batchQty.trim() || !Number.isFinite(qty) || qty <= 0) {
      setBatchError('Enter a quantity greater than 0.');
      return;
    }
    if (isWholeNumberUnit(selectedProduct.unit) && !Number.isInteger(qty)) {
      setBatchError(`Enter a whole number for ${selectedProduct.unit}.`);
      return;
    }
    if (selectedProduct.trackExpiry && !batchExpiry) {
      setBatchError('Expiry date is required for this product.');
      return;
    }

    setBatchSaving(true);
    try {
      await addProductBatch(selectedProduct.id, {
        quantity: qty,
        costPrice: batchCost.trim() ? Number(batchCost) : undefined,
        batchNumber: batchNumber.trim() || undefined,
        expiryDate: batchExpiry || undefined,
      });
      setBatchQty('');
      setBatchCost('');
      setBatchNumber('');
      setBatchExpiry('');
      setBatchFormOpen(false);
      setFeedback({
        variant: 'success',
        message: `Received ${formatQty(qty, selectedProduct.unit, selectedProduct.isFractional)} into "${selectedProduct.name}".`,
      });
      await Promise.all([loadProducts(), loadProductDetail(selectedProduct)]);
    } catch (error) {
      setBatchError(extractApiError(error, 'Could not add stock batch.').message);
    } finally {
      setBatchSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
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

      {/* Feedback Banner */}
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

      {/* Main Card */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {/* Filter Toolbar */}
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-72">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, SKU, or barcode"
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
            <button
              type="button"
              onClick={() => {
                setStockFilter((prev) => (prev === 'low' ? 'all' : 'low'));
                setPage(1);
              }}
              className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors ${
                stockFilter === 'low'
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Low &amp; out only
            </button>

            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['active', 'Active'],
                  ['archived', 'Archived'],
                  ['all', 'All'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(key);
                    setPage(1);
                  }}
                  className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    statusFilter === key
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

        {/* Loading / Error / Table / Empty */}
        {loadingList ? (
          <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500">
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-[#0F766E]"
            />
            Loading products…
          </div>
        ) : listError ? (
          <div className="p-6">
            <FormAlert
              variant="error"
              message={listError}
              action={
                <button
                  type="button"
                  onClick={loadProducts}
                  className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
                >
                  Retry
                </button>
              }
            />
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            title="No matching products"
            description={
              hasActiveFilters
                ? 'Try adjusting your search or filters.'
                : 'Add your first product to start tracking inventory and batches.'
            }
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
              products={products}
              canManageArchive={isOwner}
              onView={loadProductDetail}
              onEdit={openEditModal}
              onDelete={(product) => {
                setFeedback(null);
                setDeleteTarget(product);
              }}
              onRestore={handleRestore}
            />

            <PaginationBar
              pagination={pagination}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Product & Batch Detail Drawer */}
      <Drawer
        open={Boolean(selectedProduct)}
        onClose={() => {
          setSelectedProduct(null);
          setSelectedInventory(null);
        }}
        title={selectedProduct?.name ?? ''}
        subtitle={
          selectedProduct
            ? [selectedProduct.sku || null, selectedProduct.category]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
      >
        {selectedProduct && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-5 text-sm">
              <div>
                <p className="text-xs text-slate-500">Current stock</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {formatQty(
                    selectedInventory?.availableQuantity ?? selectedProduct.stockQuantity,
                    selectedProduct.unit,
                    selectedProduct.isFractional
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Reorder level</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {formatQty(
                    selectedProduct.reorderLevel,
                    selectedProduct.unit,
                    selectedProduct.isFractional
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Purchase / Selling</p>
                <p className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                  {formatINR(selectedProduct.costPrice)} /{' '}
                  {formatINR(selectedProduct.sellingPrice)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Margin per {selectedProduct.unit}</p>
                <p className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                  {formatINR(selectedProduct.sellingPrice - selectedProduct.costPrice)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Barcode</p>
                <p className="mt-1 font-mono font-medium text-slate-900">
                  {selectedProduct.barcode || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Expired stock</p>
                <p
                  className={`mt-1 font-mono font-medium tabular-nums ${
                    (selectedInventory?.expiredQuantity ?? 0) > 0
                      ? 'text-red-700'
                      : 'text-slate-600'
                  }`}
                >
                  {formatQty(
                    selectedInventory?.expiredQuantity ?? 0,
                    selectedProduct.unit,
                    selectedProduct.isFractional
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => openEditModal(selectedProduct)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Product
              </button>
              {selectedProduct.isActive ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setBatchFormOpen((prev) => !prev);
                      setBatchError('');
                      setBatchCost(String(selectedProduct.costPrice));
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Receive Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(selectedProduct)}
                    disabled={!isOwner}
                    className="inline-flex h-9 items-center rounded-lg border border-red-200 bg-white px-3.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Delete
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleRestore(selectedProduct)}
                  disabled={!isOwner}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore Product
                </button>
              )}
            </div>

            {batchFormOpen && selectedProduct.isActive && (
              <form
                onSubmit={handleAddBatch}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <p className="text-xs font-semibold text-slate-900">
                  Add stock batch ({selectedProduct.unit})
                </p>
                {batchError && <FormAlert variant="error" message={batchError} />}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="bat-qty" className="block text-[11px] font-medium text-slate-600">
                      Quantity *
                    </label>
                    <input
                      id="bat-qty"
                      type="number"
                      min={isWholeNumberUnit(selectedProduct.unit) ? '1' : '0.001'}
                      step={isWholeNumberUnit(selectedProduct.unit) ? '1' : '0.001'}
                      value={batchQty}
                      onChange={(e) => setBatchQty(e.target.value)}
                      disabled={batchSaving}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="bat-cost" className="block text-[11px] font-medium text-slate-600">
                      Unit cost (INR)
                    </label>
                    <input
                      id="bat-cost"
                      type="number"
                      min="0"
                      step="0.01"
                      value={batchCost}
                      onChange={(e) => setBatchCost(e.target.value)}
                      disabled={batchSaving}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="bat-no" className="block text-[11px] font-medium text-slate-600">
                      Batch number
                    </label>
                    <input
                      id="bat-no"
                      type="text"
                      value={batchNumber}
                      onChange={(e) => setBatchNumber(e.target.value)}
                      disabled={batchSaving}
                      placeholder="LOT-2612"
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="bat-exp" className="block text-[11px] font-medium text-slate-600">
                      Expiry {selectedProduct.trackExpiry ? '*' : '(optional)'}
                    </label>
                    <input
                      id="bat-exp"
                      type="date"
                      min={todayInIST()}
                      value={batchExpiry}
                      onChange={(e) => setBatchExpiry(e.target.value)}
                      disabled={batchSaving}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setBatchFormOpen(false)}
                    disabled={batchSaving}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={batchSaving}
                    className="h-8 rounded-lg bg-[#0F766E] px-3 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-60"
                  >
                    {batchSaving ? 'Adding…' : 'Save Batch'}
                  </button>
                </div>
              </form>
            )}

            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Active batches ({selectedInventory?.batchCount ?? 0})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Sales deduct stock via FEFO / FIFO (earliest expiry first, then oldest received).
              </p>

              <div className="mt-4 divide-y divide-slate-100 border-t border-slate-200">
                {loadingDetail ? (
                  <p className="py-6 text-sm text-slate-500">Loading batches…</p>
                ) : detailError ? (
                  <div className="py-4">
                    <FormAlert variant="error" message={detailError} />
                  </div>
                ) : !selectedInventory || selectedInventory.batches.length === 0 ? (
                  <p className="py-6 text-sm text-slate-500">No batches with remaining stock.</p>
                ) : (
                  selectedInventory.batches.map((batch) => {
                    const days = daysUntilExpiry(batch.expiryDate);
                    return (
                      <div key={batch.id} className="py-3.5 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium text-slate-900">
                            {batch.batchNumber}
                          </span>
                          <span className="font-mono font-medium text-slate-900 tabular-nums">
                            {formatQty(
                              batch.quantityRemaining,
                              selectedProduct.unit,
                              selectedProduct.isFractional
                            )}{' '}
                            / {batch.initialQuantity}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="tabular-nums">
                            Cost {formatINR(batch.costPrice)}
                            <span aria-hidden="true" className="mx-1.5 text-slate-300">
                              ·
                            </span>
                            Rec {formatDateIST(batch.receivedAt)}
                          </span>
                          {batch.expiryDate && (
                            <span
                              className={`font-medium tabular-nums ${
                                batch.isExpired || (days !== null && days < 0)
                                  ? 'text-red-700'
                                  : days !== null && days <= 14
                                    ? 'text-amber-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {batch.isExpired ? 'Expired ' : 'Exp '}
                              {formatDateIST(batch.expiryDate)}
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

      {/* Reusable Add / Edit Product Modal */}
      <ProductFormModal
        open={formModalState.open}
        mode={formModalState.mode}
        initialProduct={formModalState.product}
        categories={categories}
        existingSkus={existingSkus}
        hideSupplierSelect
        onClose={closeFormModal}
        onSubmit={handleFormSubmit}
      />

      {/* Delete / Archive Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete or archive product?"
        description={
          deleteTarget
            ? `If "${deleteTarget.name}" has never held stock, it will be permanently deleted. If it has stock history (with 0 stock remaining), it will be archived safely.`
            : ''
        }
        confirmLabel={deleting ? 'Processing…' : 'Confirm'}
        variant="danger"
        onConfirm={handleConfirmDelete}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
