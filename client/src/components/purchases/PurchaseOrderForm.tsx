import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { FormAlert } from '../auth/FormAlert';
import type { Product, Supplier } from '../../types';
import { formatINR, isWholeNumberUnit, todayInIST } from '../../utils/format';
import {
  calculatePurchaseTotal,
  validatePurchaseDraft,
  type PurchaseLineInput,
} from '../../utils/transactions';

interface PurchaseOrderFormProps {
  suppliers: Supplier[];
  products: Product[];
  onSubmitPurchase: (payload: {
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
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
}

function createLine(product?: Product): PurchaseLineInput {
  return {
    rowId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId: product?.id ?? '',
    quantity: '10',
    costPrice: product ? String(product.costPrice) : '',
    batchNumber: '',
    expiryDate: '',
  };
}

export function PurchaseOrderForm({
  suppliers,
  products,
  onSubmitPurchase,
}: PurchaseOrderFormProps) {
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.isActive),
    [suppliers]
  );
  const [supplierId, setSupplierId] = useState(activeSuppliers[0]?.id ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayInIST());
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<PurchaseLineInput[]>(() =>
    products[0] ? [createLine(products[0])] : []
  );
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!supplierId && activeSuppliers.length > 0) {
      setSupplierId(activeSuppliers[0].id);
    }
  }, [supplierId, activeSuppliers]);

  useEffect(() => {
    if (items.length === 0 && products.length > 0) {
      setItems([createLine(products[0])]);
    }
  }, [items.length, products]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const summary = calculatePurchaseTotal(items);

  const updateLine = (rowId: string, patch: Partial<PurchaseLineInput>) => {
    setItems((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row))
    );
    if (error) setError('');
    if (successMessage) setSuccessMessage('');
  };

  const handleAddLine = () => {
    const unusedProduct =
      products.find((p) => !items.some((i) => i.productId === p.id)) ?? products[0];
    setItems((prev) => [...prev, createLine(unusedProduct)]);
    setError('');
    setSuccessMessage('');
  };

  const handleRemoveLine = (rowId: string) => {
    setItems((prev) => prev.filter((row) => row.rowId !== rowId));
    setError('');
  };

  const handleReset = () => {
    setInvoiceNumber('');
    setNotes('');
    setPurchaseDate(todayInIST());
    setItems(products[0] ? [createLine(products[0])] : []);
    setError('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccessMessage('');

    const validationError = validatePurchaseDraft(
      supplierId,
      purchaseDate,
      items,
      products
    );
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmitPurchase({
        supplierId,
        invoiceNumber: invoiceNumber.trim() || undefined,
        purchaseDate,
        notes: notes.trim() || undefined,
        items: items.map((line) => ({
          productId: line.productId,
          quantity: Number(line.quantity),
          costPrice: Number(line.costPrice),
          batchNumber: line.batchNumber.trim() || undefined,
          expiryDate: line.expiryDate || undefined,
        })),
      });

      if (!res.ok) {
        setError(res.error ?? 'Could not record purchase.');
        return;
      }

      const supplierName =
        activeSuppliers.find((s) => s.id === supplierId)?.name ?? 'supplier';
      setSuccessMessage(
        `Purchase recorded from ${supplierName} (${formatINR(summary.total)} across ${items.length} ${items.length === 1 ? 'item' : 'items'}).`
      );
      handleReset();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Record new purchase</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Select a supplier, add products with purchase prices and batch expiry dates, and submit
          </p>
        </div>
        <button
          type="button"
          onClick={handleAddLine}
          disabled={products.length === 0 || submitting}
          className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Product Row
        </button>
      </header>

      <form onSubmit={handleSubmit} noValidate className="space-y-5 p-6">
        {error && <FormAlert variant="error" message={error} />}
        {successMessage && <FormAlert variant="success" message={successMessage} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label htmlFor="po-supplier" className="block text-xs font-medium text-slate-700">
              Supplier *
            </label>
            <select
              id="po-supplier"
              value={supplierId}
              disabled={submitting || activeSuppliers.length === 0}
              onChange={(e) => {
                setSupplierId(e.target.value);
                if (error) setError('');
              }}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50"
            >
              {activeSuppliers.length === 0 ? (
                <option value="">No active suppliers</option>
              ) : (
                activeSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="po-invoice" className="block text-xs font-medium text-slate-700">
              Supplier invoice #
            </label>
            <input
              id="po-invoice"
              type="text"
              value={invoiceNumber}
              disabled={submitting}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="e.g., DAD-1955"
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50"
            />
          </div>

          <div>
            <label htmlFor="po-date" className="block text-xs font-medium text-slate-700">
              Purchase date (IST) *
            </label>
            <input
              id="po-date"
              type="date"
              max={todayInIST()}
              value={purchaseDate}
              disabled={submitting}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50"
            />
          </div>
        </div>

        <div className="space-y-3">
          {items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
              {products.length === 0
                ? 'Add a product on the Products page first to record a purchase.'
                : 'No products added yet. Click “Add Product Row” to begin.'}
            </div>
          ) : (
            items.map((line, index) => {
              const product = productMap.get(line.productId);
              const qtyNum = Number(line.quantity);
              const costNum = Number(line.costPrice);
              const isWhole = product ? isWholeNumberUnit(product.unit) : true;
              const lineTotal =
                Number.isFinite(qtyNum) && qtyNum > 0 && Number.isFinite(costNum) && costNum >= 0
                  ? qtyNum * costNum
                  : 0;

              return (
                <div
                  key={line.rowId}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600">
                      Item {index + 1}
                      {product?.trackExpiry && (
                        <span className="ml-2 font-medium text-amber-700">
                          Expiry date required
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatINR(lineTotal)}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleRemoveLine(line.rowId)}
                          aria-label={`Remove item ${index + 1}`}
                          className="rounded-md p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                    <div className="sm:col-span-2 lg:col-span-4">
                      <label className="block text-xs font-medium text-slate-700">
                        Product *
                      </label>
                      <select
                        value={line.productId}
                        disabled={submitting}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const prod = productMap.get(nextId);
                          updateLine(line.rowId, {
                            productId: nextId,
                            costPrice: prod ? String(prod.costPrice) : line.costPrice,
                          });
                        }}
                        aria-label={`Product for item ${index + 1}`}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.unit})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Qty ({product?.unit ?? 'unit'}) *
                      </label>
                      <input
                        type="number"
                        min={isWhole ? '1' : '0.001'}
                        step={isWhole ? '1' : '0.001'}
                        value={line.quantity}
                        disabled={submitting}
                        onChange={(e) => updateLine(line.rowId, { quantity: e.target.value })}
                        aria-label={`Quantity for item ${index + 1}`}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm tabular-nums focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50"
                      />
                    </div>

                    <div className="lg:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Purchase price (₹) *
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={line.costPrice}
                        disabled={submitting}
                        onChange={(e) => updateLine(line.rowId, { costPrice: e.target.value })}
                        aria-label={`Purchase price for item ${index + 1}`}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm tabular-nums focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50"
                      />
                    </div>

                    <div className="lg:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Batch number
                      </label>
                      <input
                        type="text"
                        value={line.batchNumber}
                        disabled={submitting}
                        onChange={(e) => updateLine(line.rowId, { batchNumber: e.target.value })}
                        placeholder="B-2612"
                        aria-label={`Batch number for item ${index + 1}`}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50"
                      />
                    </div>

                    <div className="lg:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Expiry date {product?.trackExpiry ? '*' : '(opt.)'}
                      </label>
                      <input
                        type="date"
                        min={todayInIST()}
                        value={line.expiryDate}
                        disabled={submitting}
                        onChange={(e) => updateLine(line.rowId, { expiryDate: e.target.value })}
                        aria-label={`Expiry date for item ${index + 1}`}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex flex-col gap-4 border-t border-slate-200 pt-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="w-full lg:max-w-md">
            <label htmlFor="po-notes" className="block text-xs font-medium text-slate-700">
              Notes (optional)
            </label>
            <input
              id="po-notes"
              type="text"
              maxLength={500}
              value={notes}
              disabled={submitting}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery remarks or crate count"
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 lg:justify-end">
            <div className="text-left lg:text-right">
              <p className="text-xs text-slate-500">
                Purchase total ({summary.itemCount}{' '}
                {summary.itemCount === 1 ? 'item' : 'items'})
              </p>
              <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums">
                {formatINR(summary.total)}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={handleReset}
                className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                Reset
              </button>
              <button
                type="submit"
                disabled={items.length === 0 || activeSuppliers.length === 0 || submitting}
                className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting && (
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                  />
                )}
                {submitting ? 'Saving…' : 'Submit Purchase'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
