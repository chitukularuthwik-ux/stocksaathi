import type { Product } from '../types';
import { isWholeNumberUnit, roundMoney, roundQty } from './format';

export interface CartLineInput {
  productId: string;
  quantity: string;
  unitPrice: number;
}

export interface PurchaseLineInput {
  rowId: string;
  productId: string;
  quantity: string;
  costPrice: string;
  batchNumber: string;
  expiryDate: string;
}

export interface CartTotals {
  subtotal: number;
  discountApplied: number;
  total: number;
  itemCount: number;
}

export function calculateCartTotals(
  items: CartLineInput[],
  discountRaw: string | number
): CartTotals {
  let subtotal = 0;
  let itemCount = 0;

  for (const item of items) {
    const qty = Number(item.quantity);
    if (Number.isFinite(qty) && qty > 0) {
      subtotal += qty * item.unitPrice;
      itemCount += 1;
    }
  }

  subtotal = roundMoney(subtotal);
  const parsedDiscount = Number(discountRaw);
  const discountApplied =
    Number.isFinite(parsedDiscount) && parsedDiscount > 0
      ? Math.min(subtotal, roundMoney(parsedDiscount))
      : 0;

  return {
    subtotal,
    discountApplied,
    total: roundMoney(subtotal - discountApplied),
    itemCount,
  };
}

export function validateSaleCart(
  items: CartLineInput[],
  products: Product[],
  discountRaw: string
): string | null {
  if (items.length === 0) {
    return 'Add at least one product to the cart before submitting a sale.';
  }

  const discount = discountRaw.trim() === '' ? 0 : Number(discountRaw);
  if (!Number.isFinite(discount) || discount < 0) {
    return 'Discount cannot be negative.';
  }

  for (const item of items) {
    const product = products.find((p) => p.id === item.productId);
    if (!product) return 'One of the selected products is no longer available.';

    const qty = Number(item.quantity);
    if (!item.quantity.trim() || !Number.isFinite(qty) || qty <= 0) {
      return `Enter a valid quantity greater than 0 for ${product.name}.`;
    }
    if (isWholeNumberUnit(product.unit) && !Number.isInteger(qty)) {
      return `${product.name} is sold in whole ${product.unit} quantities.`;
    }
    if (roundQty(qty) > product.stockQuantity) {
      return `Only ${product.stockQuantity} ${product.unit} available for ${product.name}.`;
    }
  }

  return null;
}

export function calculatePurchaseTotal(items: PurchaseLineInput[]): {
  total: number;
  itemCount: number;
} {
  let total = 0;
  let itemCount = 0;

  for (const item of items) {
    const qty = Number(item.quantity);
    const cost = Number(item.costPrice);
    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(cost) && cost > 0) {
      total += qty * cost;
      itemCount += 1;
    }
  }

  return {
    total: roundMoney(total),
    itemCount,
  };
}

export function validatePurchaseDraft(
  supplierId: string,
  purchaseDate: string,
  items: PurchaseLineInput[],
  products: Product[]
): string | null {
  if (!supplierId) {
    return 'Select an active supplier.';
  }
  if (!purchaseDate) {
    return 'Select a purchase date.';
  }
  if (items.length === 0) {
    return 'Add at least one product to the purchase order.';
  }

  for (const item of items) {
    const product = products.find((p) => p.id === item.productId);
    if (!product) return 'Select a valid product for every line item.';

    const qty = Number(item.quantity);
    if (!item.quantity.trim() || !Number.isFinite(qty) || qty <= 0) {
      return `Enter a valid quantity greater than 0 for ${product.name}.`;
    }
    if (isWholeNumberUnit(product.unit) && !Number.isInteger(qty)) {
      return `${product.name} requires a whole-number quantity (${product.unit}).`;
    }

    const cost = Number(item.costPrice);
    if (!item.costPrice.trim() || !Number.isFinite(cost) || cost <= 0) {
      return `Enter a valid purchase price greater than ₹0 for ${product.name}.`;
    }

    if (product.trackExpiry && !item.expiryDate) {
      return `Batch expiry date is required for ${product.name}.`;
    }
  }

  return null;
}
