import type { Product, Supplier, UnitType } from '../types';
import { roundMoney, todayInIST } from './format';
import { daysUntilExpiry } from './inventory';

export type ExpiryStatus = 'expired' | 'critical' | 'expiring_soon' | 'healthy' | 'depleted';

export interface ExpiryBatchRow {
  key: string;
  productId: string;
  productName: string;
  sku: string;
  category: string;
  unit: UnitType;
  isFractional: boolean;
  supplierName: string;
  batchId: string;
  batchNumber: string;
  quantityRemaining: number;
  initialQuantity: number;
  costPrice: number;
  stockValue: number;
  receivedAt: string;
  expiryDate: string;
  daysRemaining: number;
  status: ExpiryStatus;
}

export interface ExpirySummary {
  totalTracked: number;
  expiredCount: number;
  criticalCount: number;
  expiringSoonCount: number;
  healthyCount: number;
  expiredValue: number;
  expiringSoonValue: number;
  atRiskValue: number;
}

export function classifyExpiryStatus(
  daysRemaining: number,
  quantityRemaining: number,
  soonWindowDays = 30
): ExpiryStatus {
  if (quantityRemaining <= 0) return 'depleted';
  if (daysRemaining < 0) return 'expired';
  if (daysRemaining <= 7) return 'critical';
  if (daysRemaining <= soonWindowDays) return 'expiring_soon';
  return 'healthy';
}

export function buildExpiryRows(
  products: Product[],
  suppliers: Supplier[],
  referenceDate = todayInIST(),
  soonWindowDays = 30
): ExpiryBatchRow[] {
  const supplierMap = new Map(suppliers.map((s) => [s.id, s.name]));

  const rows: ExpiryBatchRow[] = [];

  for (const product of products) {
    for (const batch of product.batches) {
      if (!batch.expiryDate) continue;
      const days = daysUntilExpiry(batch.expiryDate, referenceDate);
      if (days === null) continue;
      const status = classifyExpiryStatus(days, batch.quantityRemaining, soonWindowDays);

      rows.push({
        key: `${product.id}-${batch.id}`,
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        category: product.category,
        unit: product.unit,
        isFractional: product.isFractional,
        supplierName: product.supplierId ? supplierMap.get(product.supplierId) ?? 'Unassigned' : 'Unassigned',
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        quantityRemaining: batch.quantityRemaining,
        initialQuantity: batch.initialQuantity,
        costPrice: batch.costPrice,
        stockValue: roundMoney(batch.quantityRemaining * batch.costPrice),
        receivedAt: batch.receivedAt,
        expiryDate: batch.expiryDate,
        daysRemaining: days,
        status,
      });
    }
  }

  return rows.sort((a, b) => {
    const aDepleted = a.status === 'depleted' ? 1 : 0;
    const bDepleted = b.status === 'depleted' ? 1 : 0;
    if (aDepleted !== bDepleted) return aDepleted - bDepleted;
    if (a.daysRemaining !== b.daysRemaining) return a.daysRemaining - b.daysRemaining;
    return a.productName.localeCompare(b.productName);
  });
}

export function summarizeExpiry(rows: ExpiryBatchRow[]): ExpirySummary {
  const active = rows.filter((r) => r.status !== 'depleted');
  const expired = active.filter((r) => r.status === 'expired');
  const critical = active.filter((r) => r.status === 'critical');
  const soon = active.filter((r) => r.status === 'expiring_soon');
  const healthy = active.filter((r) => r.status === 'healthy');

  const expiredValue = roundMoney(expired.reduce((sum, r) => sum + r.stockValue, 0));
  const expiringSoonValue = roundMoney(
    [...critical, ...soon].reduce((sum, r) => sum + r.stockValue, 0)
  );

  return {
    totalTracked: active.length,
    expiredCount: expired.length,
    criticalCount: critical.length,
    expiringSoonCount: soon.length,
    healthyCount: healthy.length,
    expiredValue,
    expiringSoonValue,
    atRiskValue: roundMoney(expiredValue + expiringSoonValue),
  };
}

export function formatDaysRemaining(daysRemaining: number): string {
  if (daysRemaining < 0) {
    const overdue = Math.abs(daysRemaining);
    return `${overdue} ${overdue === 1 ? 'day' : 'days'} overdue`;
  }
  if (daysRemaining === 0) return 'Expires today';
  return `${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} left`;
}
