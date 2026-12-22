import { isWholeNumberUnit, todayInIST } from './format';
import type { UnitType } from '../types';

export const PRODUCT_CATEGORIES = [
  'Grains & Staples',
  'Pulses & Lentils',
  'Dairy & Bakery',
  'Oils & Ghee',
  'Beverages',
  'Household Care',
  'Snacks & Packaged',
  'General',
];

export const PRODUCT_UNITS: UnitType[] = [
  'pcs',
  'pack',
  'dozen',
  'box',
  'kg',
  'g',
  'l',
  'ml',
];

export interface ProductFormValues {
  name: string;
  sku: string;
  barcode?: string;
  category: string;
  unit: UnitType;
  supplierId: string;
  costPrice: string;
  sellingPrice: string;
  reorderLevel: string;
  trackExpiry: boolean;
  openingQuantity: string;
  openingBatchNumber: string;
  openingExpiryDate: string;
}

export type ProductFormErrors = Partial<Record<keyof ProductFormValues, string>>;

export function validateProductForm(
  values: ProductFormValues,
  options: {
    mode: 'add' | 'edit';
    existingSkus: string[];
    currentSku?: string;
  }
): ProductFormErrors {
  const errors: ProductFormErrors = {};

  const name = values.name.trim();
  if (!name) {
    errors.name = 'Product name is required.';
  } else if (name.length < 2) {
    errors.name = 'Product name must be at least 2 characters.';
  } else if (name.length > 120) {
    errors.name = 'Product name must be at most 120 characters.';
  }

  const sku = values.sku.trim().toUpperCase();
  if (sku) {
    if (sku.length > 40) {
      errors.sku = 'SKU must be at most 40 characters.';
    } else if (!/^[A-Z0-9-]{2,40}$/.test(sku)) {
      errors.sku = 'Use 2–40 letters, numbers, or hyphens.';
    } else {
      const normalizedCurrent = options.currentSku?.trim().toUpperCase();
      const isDuplicate = options.existingSkus.some((existing) => {
        const norm = existing.trim().toUpperCase();
        return norm !== '' && norm === sku && norm !== normalizedCurrent;
      });
      if (isDuplicate) {
        errors.sku = `SKU "${sku}" already exists.`;
      }
    }
  }

  const barcode = (values.barcode ?? '').trim();
  if (barcode && !/^\d{8,14}$/.test(barcode)) {
    errors.barcode = 'Barcode must be 8 to 14 digits.';
  }

  if (!values.category.trim()) {
    errors.category = 'Select a category.';
  }

  const costRaw = values.costPrice.trim();
  const cost = Number(costRaw);
  if (costRaw !== '' && (!Number.isFinite(cost) || cost < 0)) {
    errors.costPrice = 'Cost price cannot be negative.';
  }

  const sellRaw = values.sellingPrice.trim();
  const sell = Number(sellRaw);
  if (!sellRaw || !Number.isFinite(sell) || sell < 0) {
    errors.sellingPrice = 'Enter a valid selling price (₹0 or more).';
  }

  const reorderRaw = values.reorderLevel.trim();
  const reorder = Number(reorderRaw);
  if (reorderRaw !== '' && (!Number.isFinite(reorder) || reorder < 0)) {
    errors.reorderLevel = 'Reorder level must be 0 or greater.';
  } else if (reorderRaw !== '' && isWholeNumberUnit(values.unit) && !Number.isInteger(reorder)) {
    errors.reorderLevel = `Reorder level for ${values.unit} must be a whole number.`;
  }

  if (options.mode === 'add' && values.openingQuantity.trim() !== '') {
    const qty = Number(values.openingQuantity);
    if (!Number.isFinite(qty) || qty < 0) {
      errors.openingQuantity = 'Opening stock cannot be negative.';
    } else if (qty > 0) {
      if (isWholeNumberUnit(values.unit) && !Number.isInteger(qty)) {
        errors.openingQuantity = `Opening stock for ${values.unit} must be a whole number.`;
      }
      if (values.trackExpiry && !values.openingExpiryDate) {
        errors.openingExpiryDate = 'Expiry date is required when expiry tracking is on.';
      } else if (values.openingExpiryDate && values.openingExpiryDate < todayInIST()) {
        errors.openingExpiryDate = 'Expiry date has already passed.';
      }
    }
  }

  return errors;
}

export function hasProductFormErrors(errors: ProductFormErrors): boolean {
  return Object.keys(errors).length > 0;
}
