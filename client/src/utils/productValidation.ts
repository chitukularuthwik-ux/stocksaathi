import { isWholeNumberUnit } from './format';
import type { UnitType } from '../types';

export const PRODUCT_CATEGORIES = [
  'Grains & Staples',
  'Pulses & Lentils',
  'Dairy & Bakery',
  'Oils & Ghee',
  'Beverages',
  'Household Care',
  'Snacks & Packaged',
];

export const PRODUCT_UNITS: UnitType[] = [
  'pcs',
  'pack',
  'dozen',
  'box',
  'kg',
  'litre',
  'gm',
];

export interface ProductFormValues {
  name: string;
  sku: string;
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
  }

  const sku = values.sku.trim().toUpperCase();
  if (!sku) {
    errors.sku = 'SKU is required.';
  } else if (!/^[A-Z0-9-]{3,24}$/.test(sku)) {
    errors.sku = 'Use 3–24 letters, numbers, or hyphens.';
  } else {
    const normalizedCurrent = options.currentSku?.trim().toUpperCase();
    const isDuplicate = options.existingSkus.some((existing) => {
      const norm = existing.trim().toUpperCase();
      return norm === sku && norm !== normalizedCurrent;
    });
    if (isDuplicate) {
      errors.sku = `SKU "${sku}" already exists.`;
    }
  }

  if (!values.category.trim()) {
    errors.category = 'Select a category.';
  }

  const cost = Number(values.costPrice);
  if (!values.costPrice.trim() || !Number.isFinite(cost) || cost <= 0) {
    errors.costPrice = 'Enter a valid purchase price greater than ₹0.';
  }

  const sell = Number(values.sellingPrice);
  if (!values.sellingPrice.trim() || !Number.isFinite(sell) || sell <= 0) {
    errors.sellingPrice = 'Enter a valid selling price greater than ₹0.';
  }

  const reorder = Number(values.reorderLevel);
  if (values.reorderLevel.trim() === '' || !Number.isFinite(reorder) || reorder < 0) {
    errors.reorderLevel = 'Reorder level must be 0 or greater.';
  } else if (isWholeNumberUnit(values.unit) && !Number.isInteger(reorder)) {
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
        errors.openingExpiryDate = 'Expiry date is required for expiry-tracked opening stock.';
      }
    }
  }

  return errors;
}

export function hasProductFormErrors(errors: ProductFormErrors): boolean {
  return Object.keys(errors).length > 0;
}
