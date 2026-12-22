import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { extractApiError } from '../api/client';
import { listProducts } from '../api/productApi';
import {
  cancelSale as cancelSaleApi,
  createSale,
  getDailySalesSummary,
  listSales,
  type SalesSummaryTotals,
} from '../api/saleApi';
import { FormAlert } from '../components/auth/FormAlert';
import { ProductPickerPanel } from '../components/sales/ProductPickerPanel';
import { SalesCartPanel } from '../components/sales/SalesCartPanel';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { PaginationBar } from '../components/ui/PaginationBar';
import { useAuth } from '../context/AuthContext';
import type {
  PaginationMeta,
  PaymentMethod,
  Product,
  Sale,
  SaleStatus,
} from '../types';
import {
  formatDateIST,
  formatINR,
  formatQty,
  isWholeNumberUnit,
  roundQty,
  todayInIST,
} from '../utils/format';
import {
  calculateCartTotals,
  validateSaleCart,
  type CartLineInput,
} from '../utils/transactions';

const PAGE_SIZE = 10;

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  limit: PAGE_SIZE,
  totalItems: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};

const EMPTY_SUMMARY: SalesSummaryTotals = {
  salesCount: 0,
  subtotal: 0,
  discount: 0,
  revenue: 0,
  cost: 0,
  estimatedGrossProfit: 0,
};

export function SalesPage() {
  const { user, shopId } = useAuth();
  const isOwner = user?.role === 'owner';
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [sales, setSales] = useState<Sale[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [loadingSales, setLoadingSales] = useState(true);
  const [salesError, setSalesError] = useState('');
  const [todaySummary, setTodaySummary] = useState<SalesSummaryTotals>(EMPTY_SUMMARY);

  const [cartItems, setCartItems] = useState<CartLineInput[]>([]);
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [cartError, setCartError] = useState('');
  const [cartSuccess, setCartSuccess] = useState('');
  const [submittingSale, setSubmittingSale] = useState(false);

  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SaleStatus>('all');
  const [page, setPage] = useState(1);

  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      searchInputRef.current?.focus();
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const loadProducts = useCallback(async () => {
    if (!shopId) return;
    setLoadingProducts(true);
    try {
      const res = await listProducts({ status: 'active', limit: 100, sort: 'name' });
      setProducts(res.products);
    } catch {
      // Non-blocking: picker shows empty until retried
    } finally {
      setLoadingProducts(false);
    }
  }, [shopId]);

  const loadTodaySummary = useCallback(async () => {
    if (!shopId) return;
    try {
      const res = await getDailySalesSummary(todayInIST());
      setTodaySummary(res.summary);
    } catch {
      // Non-blocking summary strip
    }
  }, [shopId]);

  const loadSales = useCallback(async () => {
    if (!shopId) return;
    setLoadingSales(true);
    setSalesError('');
    try {
      const res = await listSales({
        page,
        limit: PAGE_SIZE,
        paymentMethod: paymentFilter !== 'all' ? paymentFilter : undefined,
        status: statusFilter,
        sort: '-soldAt',
      });
      setSales(res.sales);
      setPagination(res.pagination);
    } catch (error) {
      setSalesError(extractApiError(error, 'Could not load sales.').message);
      setSales([]);
      setPagination(EMPTY_PAGINATION);
    } finally {
      setLoadingSales(false);
    }
  }, [shopId, page, paymentFilter, statusFilter]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    loadTodaySummary();
  }, [loadTodaySummary]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  useEffect(() => {
    setCartItems([]);
    setDiscount('0');
    setSelectedSale(null);
    setCartError('');
    setCartSuccess('');
  }, [shopId]);

  const cartQuantities = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) {
      const qty = Number(item.quantity);
      if (Number.isFinite(qty) && qty > 0) {
        map.set(item.productId, roundQty((map.get(item.productId) ?? 0) + qty));
      }
    }
    return map;
  }, [cartItems]);

  const handleAddToCart = (product: Product) => {
    setCartError('');
    setCartSuccess('');
    setCartItems((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        const current = Number(existing.quantity) || 0;
        const step = product.isFractional ? 0.5 : 1;
        const nextQty = Math.min(product.stockQuantity, roundQty(current + step));
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: String(nextQty) } : i
        );
      }
      const initialQty = product.stockQuantity >= 1 ? 1 : product.stockQuantity;
      return [
        ...prev,
        {
          productId: product.id,
          quantity: String(initialQty),
          unitPrice: product.sellingPrice,
        },
      ];
    });
  };

  const handleQuantityChange = (productId: string, nextQuantity: string) => {
    setCartError('');
    setCartSuccess('');
    setCartItems((prev) =>
      prev.map((item) =>
        item.productId === productId ? { ...item, quantity: nextQuantity } : item
      )
    );
  };

  const handleStepQuantity = (productId: string, delta: number) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    setCartError('');
    setCartSuccess('');
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const current = Number(item.quantity) || 0;
          const next = roundQty(current + delta);
          if (next <= 0) return null;
          return { ...item, quantity: String(Math.min(product.stockQuantity, next)) };
        })
        .filter((item): item is CartLineInput => item !== null)
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCartError('');
    setCartItems((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleClearCart = () => {
    setCartItems([]);
    setDiscount('0');
    setCartError('');
    setCartSuccess('');
  };

  const handleSubmitSale = async () => {
    setCartError('');
    setCartSuccess('');

    const validationError = validateSaleCart(cartItems, products, discount);
    if (validationError) {
      setCartError(validationError);
      return;
    }

    const totals = calculateCartTotals(cartItems, discount);
    setSubmittingSale(true);
    try {
      const created = await createSale({
        items: cartItems.map((item) => ({
          productId: item.productId,
          quantity: Number(item.quantity),
          unitPrice: item.unitPrice,
        })),
        discount: totals.discountApplied,
        paymentMethod,
      });

      setCartItems([]);
      setDiscount('0');
      setPage(1);
      setCartSuccess(
        `Sale ${created.invoiceNumber} recorded (${formatINR(created.totalAmount)} via ${created.paymentMethod.toUpperCase()}). Stock updated.`
      );
      await Promise.all([loadProducts(), loadSales(), loadTodaySummary()]);
    } catch (error) {
      setCartError(extractApiError(error, 'Unable to submit sale.').message);
    } finally {
      setSubmittingSale(false);
    }
  };

  const handleCancelSale = async (saleId: string) => {
    setCancelError('');
    setCancelling(true);
    try {
      const res = await cancelSaleApi(saleId);
      setSelectedSale(res.sale);
      await Promise.all([loadProducts(), loadSales(), loadTodaySummary()]);
    } catch (error) {
      setCancelError(extractApiError(error, 'Could not cancel sale.').message);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
          Sales
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Add products to the cart, deduct batches via FEFO / FIFO, and review live transaction history.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {loadingProducts && products.length === 0 ? (
            <div className="flex items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
              <span
                aria-hidden="true"
                className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-[#0F766E]"
              />
              Loading products…
            </div>
          ) : (
            <ProductPickerPanel
              products={products}
              cartQuantities={cartQuantities}
              searchInputRef={searchInputRef}
              onAddToCart={handleAddToCart}
            />
          )}
        </div>
        <div className="lg:col-span-5">
          <SalesCartPanel
            items={cartItems}
            products={products}
            discount={discount}
            paymentMethod={paymentMethod}
            error={cartError}
            successMessage={cartSuccess}
            submitting={submittingSale}
            onQuantityChange={handleQuantityChange}
            onStepQuantity={handleStepQuantity}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
            onDiscountChange={setDiscount}
            onPaymentMethodChange={setPaymentMethod}
            onSubmitSale={handleSubmitSale}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-3">
        <div className="border-b border-slate-200 px-5 py-4 sm:border-r sm:border-b-0">
          <p className="text-xs text-slate-500">Today&apos;s completed invoices (IST)</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
            {todaySummary.salesCount}
          </p>
        </div>
        <div className="border-b border-slate-200 px-5 py-4 sm:border-r sm:border-b-0">
          <p className="text-xs text-slate-500">Today&apos;s net revenue</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
            {formatINR(todaySummary.revenue)}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">Today&apos;s estimated gross profit</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
            {formatINR(todaySummary.estimatedGrossProfit)}
          </p>
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Transaction history</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Click an invoice number to view FEFO batch allocations
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              {(['all', 'completed', 'cancelled'] as const).map((status) => (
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
              id="payment-filter"
              aria-label="Filter by payment method"
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value as 'all' | PaymentMethod);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none"
            >
              <option value="all">All methods</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
            </select>
          </div>
        </div>

        {loadingSales ? (
          <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500">
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-[#0F766E]"
            />
            Loading sales…
          </div>
        ) : salesError ? (
          <div className="p-6">
            <FormAlert
              variant="error"
              message={salesError}
              action={
                <button
                  type="button"
                  onClick={loadSales}
                  className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
                >
                  Retry
                </button>
              }
            />
          </div>
        ) : sales.length === 0 ? (
          <EmptyState
            title="No sales found"
            description="Record your first sale using the product picker above, or adjust your filters."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-5 py-3 whitespace-nowrap">Invoice</th>
                    <th className="px-4 py-3 whitespace-nowrap">Date (IST)</th>
                    <th className="px-4 py-3 whitespace-nowrap">Items</th>
                    <th className="px-4 py-3 whitespace-nowrap">Payment</th>
                    <th className="px-4 py-3 whitespace-nowrap">Status</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Total</th>
                    <th className="px-5 py-3 text-right whitespace-nowrap">Est. profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sales.map((sale) => (
                    <tr key={sale.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setCancelError('');
                            setSelectedSale(sale);
                          }}
                          className="font-mono text-[13px] font-medium text-slate-900 hover:text-[#0F766E]"
                        >
                          {sale.invoiceNumber}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 tabular-nums">
                        {formatDateIST(sale.soldAt, true)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 tabular-nums">
                        {sale.items.length} {sale.items.length === 1 ? 'item' : 'items'}
                      </td>
                      <td className="px-4 py-3.5 text-xs uppercase tracking-wide whitespace-nowrap text-slate-600">
                        {sale.paymentMethod}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium capitalize ${
                            sale.status === 'completed' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {sale.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-medium whitespace-nowrap text-slate-900 tabular-nums">
                        {formatINR(sale.totalAmount)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono whitespace-nowrap text-slate-600 tabular-nums">
                        {sale.status === 'completed' ? formatINR(sale.estimatedGrossProfit) : '—'}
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
        open={Boolean(selectedSale)}
        onClose={() => setSelectedSale(null)}
        title={selectedSale?.invoiceNumber ?? ''}
        subtitle={
          selectedSale
            ? `${formatDateIST(selectedSale.soldAt, true)} · ${selectedSale.paymentMethod.toUpperCase()}`
            : undefined
        }
        footer={
          selectedSale && selectedSale.status === 'completed' ? (
            <div className="space-y-2">
              {cancelError && <FormAlert variant="error" message={cancelError} />}
              <button
                type="button"
                onClick={() => handleCancelSale(selectedSale.id)}
                disabled={!isOwner || cancelling}
                className="h-9 w-full rounded-lg border border-red-200 bg-white text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {cancelling
                  ? 'Cancelling…'
                  : `Cancel sale & restore batches${!isOwner ? ' (Owner only)' : ''}`}
              </button>
            </div>
          ) : undefined
        }
      >
        {selectedSale && (
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <p
                  className={`mt-1 font-medium capitalize ${
                    selectedSale.status === 'completed' ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {selectedSale.status}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Discount</p>
                <p className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                  {formatINR(selectedSale.discount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total amount</p>
                <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                  {formatINR(selectedSale.totalAmount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Est. gross profit</p>
                <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                  {selectedSale.status === 'completed'
                    ? formatINR(selectedSale.estimatedGrossProfit)
                    : '—'}
                </p>
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-slate-900">Line items &amp; FEFO allocations</h3>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-200">
                {selectedSale.items.map((item) => (
                  <div key={`${item.productId}-${item.lineTotal}`} className="py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-900">{item.productName}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatQty(item.quantity, item.unit, !isWholeNumberUnit(item.unit))} ×{' '}
                          {formatINR(item.unitPrice)}
                        </p>
                      </div>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {formatINR(item.lineTotal)}
                      </span>
                    </div>
                    <div className="mt-2 space-y-1 text-xs text-slate-500">
                      {item.allocations.map((alloc) => (
                        <p key={`${alloc.batchId}-${alloc.quantity}`} className="font-mono tabular-nums">
                          Batch {alloc.batchNumber}: {alloc.quantity} {item.unit} @{' '}
                          {formatINR(alloc.unitCost)}
                        </p>
                      ))}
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
