import { Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { FormAlert } from '../auth/FormAlert';
import type { PaymentMethod, Product } from '../../types';
import { formatINR, formatQty } from '../../utils/format';
import { calculateCartTotals, type CartLineInput } from '../../utils/transactions';

interface SalesCartPanelProps {
  items: CartLineInput[];
  products: Product[];
  discount: string;
  paymentMethod: PaymentMethod;
  error: string;
  successMessage: string;
  submitting?: boolean;
  onQuantityChange: (productId: string, nextQuantity: string) => void;
  onStepQuantity: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onDiscountChange: (value: string) => void;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  onSubmitSale: () => void;
}

export function SalesCartPanel({
  items,
  products,
  discount,
  paymentMethod,
  error,
  successMessage,
  submitting = false,
  onQuantityChange,
  onStepQuantity,
  onRemoveItem,
  onClearCart,
  onDiscountChange,
  onPaymentMethodChange,
  onSubmitSale,
}: SalesCartPanelProps) {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const totals = calculateCartTotals(items, discount);

  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2">
          <ShoppingCart className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">
            Cart ({items.length})
          </h2>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            className="text-xs font-medium text-slate-500 transition-colors hover:text-red-700"
          >
            Clear cart
          </button>
        )}
      </header>

      <div className="flex-1 space-y-4 p-5">
        {error && <FormAlert variant="error" message={error} />}
        {successMessage && <FormAlert variant="success" message={successMessage} />}

        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 px-4 py-10 text-center">
            <ShoppingCart className="h-6 w-6 text-slate-300" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">Your cart is empty</p>
            <p className="mt-1 text-xs text-slate-500">
              Select products from the list to build this invoice.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {items.map((item) => {
              const product = productMap.get(item.productId);
              if (!product) return null;
              const qtyNum = Number(item.quantity);
              const lineTotal =
                Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum * item.unitPrice : 0;
              const step = product.isFractional ? 0.5 : 1;

              return (
                <div key={item.productId} className="space-y-2.5 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {product.name}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatINR(item.unitPrice)} / {product.unit}
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        Max {formatQty(product.stockQuantity, product.unit, product.isFractional)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.productId)}
                      aria-label={`Remove ${product.name}`}
                      className="rounded-md p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onStepQuantity(item.productId, -step)}
                        aria-label={`Decrease quantity for ${product.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={product.isFractional ? '0.001' : '1'}
                        step={product.isFractional ? '0.1' : '1'}
                        value={item.quantity}
                        onChange={(e) => onQuantityChange(item.productId, e.target.value)}
                        aria-label={`Quantity for ${product.name}`}
                        className="h-8 w-20 rounded-lg border border-slate-300 px-2 text-center font-mono text-sm text-slate-900 tabular-nums focus:border-[#0F766E] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => onStepQuantity(item.productId, step)}
                        aria-label={`Increase quantity for ${product.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <span className="ml-1 text-xs text-slate-500">{product.unit}</span>
                    </div>

                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {formatINR(lineTotal)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sale-discount" className="block text-xs font-medium text-slate-700">
              Discount (INR)
            </label>
            <input
              id="sale-discount"
              type="number"
              min="0"
              step="1"
              value={discount}
              onChange={(e) => onDiscountChange(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <fieldset>
            <legend className="text-xs font-medium text-slate-700">Payment method</legend>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              {(['upi', 'cash', 'card'] as const).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => onPaymentMethodChange(method)}
                  className={`h-9 rounded-lg border text-xs font-medium uppercase transition-colors ${
                    paymentMethod === method
                      ? 'border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="space-y-1.5 border-t border-slate-100 pt-4 text-sm">
          <div className="flex items-center justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatINR(totals.subtotal)}</span>
          </div>
          {totals.discountApplied > 0 && (
            <div className="flex items-center justify-between text-slate-600">
              <span>Discount</span>
              <span className="font-mono tabular-nums">
                −{formatINR(totals.discountApplied)}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-base font-semibold text-slate-900">
            <span>Total</span>
            <span className="font-display text-xl tabular-nums">
              {formatINR(totals.total)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onSubmitSale}
          disabled={items.length === 0 || submitting}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting && (
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
            />
          )}
          {submitting ? 'Submitting…' : 'Submit Sale'}
        </button>
      </div>
    </section>
  );
}
