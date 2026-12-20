import type { Product, Purchase, Sale, Supplier } from '../types';
import { roundMoney, roundQty, todayInIST } from './format';
import { daysUntilExpiry, getStockHealth } from './inventory';

export interface ExpiringBatchItem {
  key: string;
  productId: string;
  productName: string;
  unit: string;
  isFractional: boolean;
  batchNumber: string;
  quantityRemaining: number;
  expiryDate: string;
  daysLeft: number;
}

export interface TopSellingProduct {
  productId: string;
  name: string;
  shortName: string;
  unit: string;
  quantitySold: number;
  revenue: number;
  estimatedProfit: number;
}

export type TransactionType = 'sale' | 'purchase';

export interface RecentTransaction {
  id: string;
  type: TransactionType;
  reference: string;
  party: string;
  dateSort: string;
  displayDate: string;
  status: string;
  amount: number;
  profit?: number;
}

export interface DashboardMetrics {
  totalProducts: number;
  activeProducts: number;
  inventoryValue: number;
  todaysSalesCount: number;
  todaysSalesRevenue: number;
  estimatedGrossProfit: number;
  grossMarginPct: number;
  activeSuppliers: number;
  lowStockProducts: Product[];
  expiringBatches: ExpiringBatchItem[];
}

export function computeDashboardMetrics(
  products: Product[],
  sales: Sale[],
  suppliers: Supplier[],
  referenceDate = todayInIST(),
  expiryWindowDays = 14
): DashboardMetrics {
  const activeProducts = products.filter((p) => p.isActive);
  const inventoryValue = roundMoney(
    products.reduce(
      (sum, p) => sum + p.batches.reduce((bs, b) => bs + b.quantityRemaining * b.costPrice, 0),
      0
    )
  );

  const completedSales = sales.filter((s) => s.status === 'completed');
  const todaysCompleted = completedSales.filter((s) => s.soldDateIST === referenceDate);
  const todaysSalesRevenue = roundMoney(
    todaysCompleted.reduce((sum, s) => sum + s.totalAmount, 0)
  );

  const totalCompletedRevenue = roundMoney(
    completedSales.reduce((sum, s) => sum + s.totalAmount, 0)
  );
  const estimatedGrossProfit = roundMoney(
    completedSales.reduce((sum, s) => sum + s.estimatedGrossProfit, 0)
  );
  const grossMarginPct =
    totalCompletedRevenue > 0
      ? Math.round((estimatedGrossProfit / totalCompletedRevenue) * 1000) / 10
      : 0;

  const lowStockProducts = products
    .filter((p) => getStockHealth(p) !== 'in_stock')
    .sort((a, b) => a.stockQuantity - b.stockQuantity);

  const expiringBatches: ExpiringBatchItem[] = products
    .flatMap((p) =>
      p.batches
        .filter((b) => b.quantityRemaining > 0 && b.expiryDate)
        .map((b) => ({
          key: `${p.id}-${b.id}`,
          productId: p.id,
          productName: p.name,
          unit: p.unit,
          isFractional: p.isFractional,
          batchNumber: b.batchNumber,
          quantityRemaining: b.quantityRemaining,
          expiryDate: b.expiryDate!,
          daysLeft: daysUntilExpiry(b.expiryDate, referenceDate) ?? 999,
        }))
    )
    .filter((item) => item.daysLeft <= expiryWindowDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  return {
    totalProducts: products.length,
    activeProducts: activeProducts.length,
    inventoryValue,
    todaysSalesCount: todaysCompleted.length,
    todaysSalesRevenue,
    estimatedGrossProfit,
    grossMarginPct,
    activeSuppliers: suppliers.filter((s) => s.isActive).length,
    lowStockProducts,
    expiringBatches,
  };
}

function shortenProductName(name: string, maxLength = 18): string {
  const withoutSize = name.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (withoutSize.length <= maxLength) return withoutSize;
  const words = withoutSize.split(/\s+/);
  let result = words[0] ?? withoutSize;
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${result} ${words[i]}`;
    if (candidate.length > maxLength) break;
    result = candidate;
  }
  return result.length > maxLength ? `${result.slice(0, maxLength - 1).trim()}…` : result;
}

export function computeTopSellingProducts(sales: Sale[], limit = 5): TopSellingProduct[] {
  const map = new Map<string, TopSellingProduct>();

  for (const sale of sales) {
    if (sale.status !== 'completed') continue;
    for (const item of sale.items) {
      const existing = map.get(item.productId);
      const itemProfit = roundMoney(item.lineTotal - item.lineCost);
      if (existing) {
        existing.quantitySold = roundQty(existing.quantitySold + item.quantity);
        existing.revenue = roundMoney(existing.revenue + item.lineTotal);
        existing.estimatedProfit = roundMoney(existing.estimatedProfit + itemProfit);
      } else {
        map.set(item.productId, {
          productId: item.productId,
          name: item.productName,
          shortName: shortenProductName(item.productName),
          unit: item.unit,
          quantitySold: roundQty(item.quantity),
          revenue: roundMoney(item.lineTotal),
          estimatedProfit: itemProfit,
        });
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

export function buildRecentTransactions(
  sales: Sale[],
  purchases: Purchase[],
  filter: 'all' | TransactionType = 'all',
  limit = 6
): RecentTransaction[] {
  const txns: RecentTransaction[] = [];

  if (filter === 'all' || filter === 'sale') {
    for (const s of sales) {
      txns.push({
        id: `sale-${s.id}`,
        type: 'sale',
        reference: s.invoiceNumber,
        party: `${s.paymentMethod.toUpperCase()} · ${s.recordedBy}`,
        dateSort: s.soldAt,
        displayDate: s.soldDateIST,
        status: s.status,
        amount: s.totalAmount,
        profit: s.status === 'completed' ? s.estimatedGrossProfit : undefined,
      });
    }
  }

  if (filter === 'all' || filter === 'purchase') {
    for (const p of purchases) {
      txns.push({
        id: `pur-${p.id}`,
        type: 'purchase',
        reference: p.invoiceNumber ?? 'Purchase order',
        party: p.supplierName,
        dateSort: `${p.purchaseDate}T09:00:00+05:30`,
        displayDate: p.purchaseDate,
        status: p.status,
        amount: p.totalAmount,
      });
    }
  }

  return txns
    .sort((a, b) => Date.parse(b.dateSort) - Date.parse(a.dateSort))
    .slice(0, limit);
}
