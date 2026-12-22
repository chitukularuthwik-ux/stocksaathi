import { useEffect, useState, type FormEvent } from 'react';
import { FormAlert } from '../auth/FormAlert';
import { Modal } from '../ui/Modal';
import type { Product, Supplier, UnitType } from '../../types';
import { formatINR, formatQty, isWholeNumberUnit, todayInIST } from '../../utils/format';
import {
  hasProductFormErrors,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  validateProductForm,
  type ProductFormErrors,
  type ProductFormValues,
} from '../../utils/productValidation';

interface ProductFormModalProps {
  open: boolean;
  mode: 'add' | 'edit';
  initialProduct?: Product | null;
  suppliers?: Supplier[];
  categories?: string[];
  existingSkus: string[];
  hideSupplierSelect?: boolean;
  onClose: () => void;
  onSubmit: (
    values: ProductFormValues
  ) => Promise<{ ok: boolean; error?: string; fieldErrors?: Record<string, string> }> | {
    ok: boolean;
    error?: string;
    fieldErrors?: Record<string, string>;
  };
}

function buildInitialValues(product?: Product | null): ProductFormValues {
  if (!product) {
    return {
      name: '',
      sku: '',
      barcode: '',
      category: PRODUCT_CATEGORIES[0],
      unit: 'pcs',
      supplierId: '',
      costPrice: '0',
      sellingPrice: '',
      reorderLevel: '10',
      trackExpiry: false,
      openingQuantity: '',
      openingBatchNumber: '',
      openingExpiryDate: '',
    };
  }
  return {
    name: product.name,
    sku: product.sku,
    barcode: product.barcode ?? '',
    category: product.category,
    unit: product.unit,
    supplierId: product.supplierId ?? '',
    costPrice: String(product.costPrice),
    sellingPrice: String(product.sellingPrice),
    reorderLevel: String(product.reorderLevel),
    trackExpiry: product.trackExpiry,
    openingQuantity: '',
    openingBatchNumber: '',
    openingExpiryDate: '',
  };
}

export function ProductFormModal({
  open,
  mode,
  initialProduct,
  suppliers = [],
  categories,
  existingSkus,
  hideSupplierSelect = false,
  onClose,
  onSubmit,
}: ProductFormModalProps) {
  const [values, setValues] = useState<ProductFormValues>(() =>
    buildInitialValues(initialProduct)
  );
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValues(buildInitialValues(mode === 'edit' ? initialProduct : null));
    setErrors({});
    setSubmitError('');
    setSubmitting(false);
  }, [open, mode, initialProduct]);

  const updateField = <K extends keyof ProductFormValues>(
    field: K,
    value: ProductFormValues[K]
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError('');

    const validationErrors = validateProductForm(values, {
      mode,
      existingSkus,
      currentSku: mode === 'edit' ? initialProduct?.sku : undefined,
    });
    if (hasProductFormErrors(validationErrors)) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmit(values);
      if (!res.ok) {
        if (res.fieldErrors) {
          setErrors((prev) => ({
            ...prev,
            name: res.fieldErrors?.name ?? prev.name,
            sku: res.fieldErrors?.sku ?? prev.sku,
            barcode: res.fieldErrors?.barcode ?? prev.barcode,
            category: res.fieldErrors?.category ?? prev.category,
            unit: res.fieldErrors?.unit ?? prev.unit,
            costPrice: res.fieldErrors?.costPrice ?? prev.costPrice,
            sellingPrice: res.fieldErrors?.sellingPrice ?? prev.sellingPrice,
            reorderLevel: res.fieldErrors?.reorderLevel ?? prev.reorderLevel,
            openingQuantity:
              res.fieldErrors?.['openingStock.quantity'] ?? prev.openingQuantity,
            openingExpiryDate:
              res.fieldErrors?.['openingStock.expiryDate'] ?? prev.openingExpiryDate,
          }));
        }
        setSubmitError(res.error ?? 'Could not save product.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const costNum = Number(values.costPrice);
  const sellNum = Number(values.sellingPrice);
  const showMarginPreview =
    values.costPrice.trim() !== '' &&
    values.sellingPrice.trim() !== '' &&
    Number.isFinite(costNum) &&
    Number.isFinite(sellNum) &&
    sellNum > 0;
  const marginValue = showMarginPreview ? sellNum - costNum : 0;

  const baseCategories = categories && categories.length > 0 ? categories : PRODUCT_CATEGORIES;
  const categoryOptions = baseCategories.includes(values.category)
    ? baseCategories
    : [values.category, ...baseCategories];

  const fieldClass = (hasError?: string) =>
    `mt-1 h-10 w-full rounded-lg border px-3 text-sm text-slate-900 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500 ${
      hasError
        ? 'border-red-400 bg-red-50/40 focus:border-red-500'
        : 'border-slate-300 bg-white focus:border-[#0F766E]'
    }`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'add' ? 'Add Product' : 'Edit Product'}
      description={
        mode === 'add'
          ? 'Add a new SKU with pricing, reorder level, and optional opening stock.'
          : 'Update pricing, SKU/barcode, category, or reorder threshold.'
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && <FormAlert variant="error" message={submitError} />}

        {mode === 'edit' && initialProduct && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <span>
              Current stock:{' '}
              <strong className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatQty(
                  initialProduct.stockQuantity,
                  initialProduct.unit,
                  initialProduct.isFractional
                )}
              </strong>
            </span>
            <span>Stock updates are recorded through batches, Purchases, and Sales.</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700">
              Product name *
            </label>
            <input
              id="prod-name"
              type="text"
              value={values.name}
              onChange={(e) => updateField('name', e.target.value)}
              disabled={submitting}
              placeholder="e.g., Fortune Kachi Ghani Mustard Oil (1 L)"
              aria-invalid={Boolean(errors.name)}
              className={fieldClass(errors.name)}
            />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="prod-sku" className="block text-xs font-medium text-slate-700">
              SKU (optional)
            </label>
            <input
              id="prod-sku"
              type="text"
              value={values.sku}
              onChange={(e) => updateField('sku', e.target.value)}
              disabled={submitting}
              placeholder="OIL-MST-01"
              aria-invalid={Boolean(errors.sku)}
              className={`${fieldClass(errors.sku)} font-mono uppercase`}
            />
            {errors.sku && <p className="mt-1 text-xs text-red-600">{errors.sku}</p>}
          </div>

          <div>
            <label htmlFor="prod-barcode" className="block text-xs font-medium text-slate-700">
              Barcode (optional)
            </label>
            <input
              id="prod-barcode"
              type="text"
              inputMode="numeric"
              value={values.barcode ?? ''}
              onChange={(e) => updateField('barcode', e.target.value)}
              disabled={submitting}
              placeholder="8 to 14 digits"
              aria-invalid={Boolean(errors.barcode)}
              className={`${fieldClass(errors.barcode)} font-mono`}
            />
            {errors.barcode && <p className="mt-1 text-xs text-red-600">{errors.barcode}</p>}
          </div>

          <div>
            <label htmlFor="prod-category" className="block text-xs font-medium text-slate-700">
              Category *
            </label>
            <select
              id="prod-category"
              value={values.category}
              onChange={(e) => updateField('category', e.target.value)}
              disabled={submitting}
              className={fieldClass(errors.category)}
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {errors.category && <p className="mt-1 text-xs text-red-600">{errors.category}</p>}
          </div>

          <div>
            <label htmlFor="prod-unit" className="block text-xs font-medium text-slate-700">
              Unit
            </label>
            <select
              id="prod-unit"
              value={values.unit}
              onChange={(e) => updateField('unit', e.target.value as UnitType)}
              disabled={submitting}
              className={fieldClass(errors.unit)}
            >
              {PRODUCT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u} ({isWholeNumberUnit(u) ? 'whole' : 'fractional'})
                </option>
              ))}
            </select>
            {errors.unit && <p className="mt-1 text-xs text-red-600">{errors.unit}</p>}
          </div>

          {!hideSupplierSelect && (
            <div className="sm:col-span-2">
              <label htmlFor="prod-supplier" className="block text-xs font-medium text-slate-700">
                Primary supplier
              </label>
              <select
                id="prod-supplier"
                value={values.supplierId}
                onChange={(e) => updateField('supplierId', e.target.value)}
                disabled={submitting}
                className={fieldClass()}
              >
                <option value="">Unlinked</option>
                {suppliers
                  .filter((s) => s.isActive || s.id === initialProduct?.supplierId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {!s.isActive ? ' (archived)' : ''}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="prod-cost" className="block text-xs font-medium text-slate-700">
              Purchase price (INR)
            </label>
            <input
              id="prod-cost"
              min="0"
              step="0.01"
              type="number"
              value={values.costPrice}
              onChange={(e) => updateField('costPrice', e.target.value)}
              disabled={submitting}
              placeholder="0.00"
              aria-invalid={Boolean(errors.costPrice)}
              className={`${fieldClass(errors.costPrice)} font-mono tabular-nums`}
            />
            {errors.costPrice && <p className="mt-1 text-xs text-red-600">{errors.costPrice}</p>}
          </div>

          <div>
            <label htmlFor="prod-sell" className="block text-xs font-medium text-slate-700">
              Selling price (INR) *
            </label>
            <input
              id="prod-sell"
              min="0"
              step="0.01"
              type="number"
              value={values.sellingPrice}
              onChange={(e) => updateField('sellingPrice', e.target.value)}
              disabled={submitting}
              placeholder="0.00"
              aria-invalid={Boolean(errors.sellingPrice)}
              className={`${fieldClass(errors.sellingPrice)} font-mono tabular-nums`}
            />
            {errors.sellingPrice ? (
              <p className="mt-1 text-xs text-red-600">{errors.sellingPrice}</p>
            ) : (
              showMarginPreview && (
                <p
                  className={`mt-1 text-xs tabular-nums ${
                    marginValue < 0 ? 'text-amber-700' : 'text-slate-500'
                  }`}
                >
                  {marginValue < 0
                    ? `Below purchase price (${formatINR(marginValue)} / ${values.unit})`
                    : `Est. margin: ${formatINR(marginValue)} / ${values.unit}`}
                </p>
              )
            )}
          </div>

          <div>
            <label htmlFor="prod-reorder" className="block text-xs font-medium text-slate-700">
              Reorder level
            </label>
            <input
              id="prod-reorder"
              min="0"
              step={isWholeNumberUnit(values.unit) ? '1' : '0.001'}
              type="number"
              value={values.reorderLevel}
              onChange={(e) => updateField('reorderLevel', e.target.value)}
              disabled={submitting}
              aria-invalid={Boolean(errors.reorderLevel)}
              className={`${fieldClass(errors.reorderLevel)} font-mono tabular-nums`}
            />
            {errors.reorderLevel && (
              <p className="mt-1 text-xs text-red-600">{errors.reorderLevel}</p>
            )}
          </div>

          {mode === 'add' && (
            <div>
              <label htmlFor="prod-opening" className="block text-xs font-medium text-slate-700">
                Opening stock (optional)
              </label>
              <input
                id="prod-opening"
                min="0"
                step={isWholeNumberUnit(values.unit) ? '1' : '0.001'}
                type="number"
                value={values.openingQuantity}
                onChange={(e) => updateField('openingQuantity', e.target.value)}
                disabled={submitting}
                placeholder="0"
                aria-invalid={Boolean(errors.openingQuantity)}
                className={`${fieldClass(errors.openingQuantity)} font-mono tabular-nums`}
              />
              {errors.openingQuantity && (
                <p className="mt-1 text-xs text-red-600">{errors.openingQuantity}</p>
              )}
            </div>
          )}
        </div>

        <label className="flex items-center gap-2.5 pt-1 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={values.trackExpiry}
            onChange={(e) => updateField('trackExpiry', e.target.checked)}
            disabled={submitting}
            className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
          />
          Track expiry dates on batches
        </label>

        {mode === 'add' && Number(values.openingQuantity) > 0 && (
          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prod-batch" className="block text-xs font-medium text-slate-700">
                Opening batch number
              </label>
              <input
                id="prod-batch"
                type="text"
                value={values.openingBatchNumber}
                onChange={(e) => updateField('openingBatchNumber', e.target.value)}
                disabled={submitting}
                placeholder="OPN-2612"
                className={`${fieldClass()} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="prod-expiry" className="block text-xs font-medium text-slate-700">
                Expiry date {values.trackExpiry ? '*' : '(optional)'}
              </label>
              <input
                id="prod-expiry"
                type="date"
                min={todayInIST()}
                value={values.openingExpiryDate}
                onChange={(e) => updateField('openingExpiryDate', e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(errors.openingExpiryDate)}
                className={fieldClass(errors.openingExpiryDate)}
              />
              {errors.openingExpiryDate && (
                <p className="mt-1 text-xs text-red-600">{errors.openingExpiryDate}</p>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
          >
            {submitting && (
              <span
                aria-hidden="true"
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
              />
            )}
            {submitting
              ? 'Saving…'
              : mode === 'add'
                ? 'Save Product'
                : 'Save Changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
