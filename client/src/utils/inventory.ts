import type { Batch, BatchAllocation, Product } from '../types';
import { roundMoney, roundQty, todayInIST } from './format';

export type StockHealth = 'in_stock' | 'low_stock' | 'out_of_stock';

export function getStockHealth(product: Pick<Product, 'stockQuantity' | 'reorderLevel'>): StockHealth {
  if (product.stockQuantity <= 0) return 'out_of_stock';
  if (product.stockQuantity <= product.reorderLevel) return 'low_stock';
  return 'in_stock';
}

export function daysUntilExpiry(expiryDate?: string, referenceDate = todayInIST()): number | null {
  if (!expiryDate) return null;
  const expMs = Date.parse(`${expiryDate}T00:00:00Z`);
  const refMs = Date.parse(`${referenceDate}T00:00:00Z`);
  if (Number.isNaN(expMs) || Number.isNaN(refMs)) return null;
  return Math.round((expMs - refMs) / 86_400_000);
}

export function isBatchExpired(batch: Pick<Batch, 'expiryDate'>, referenceDate = todayInIST()): boolean {
  const days = daysUntilExpiry(batch.expiryDate, referenceDate);
  return days !== null && days < 0;
}

export function allocateBatchesFEFO(
  batches: Batch[],
  requestedQty: number,
  referenceDate = todayInIST()
): { allocations: BatchAllocation[]; remainingBatches: Batch[]; totalCost: number; shortfall: number } {
  const eligible = batches
    .filter((b) => b.quantityRemaining > 0 && !isBatchExpired(b, referenceDate))
    .sort((a, b) => {
      if (a.expiryDate && b.expiryDate) {
        const cmp = a.expiryDate.localeCompare(b.expiryDate);
        if (cmp !== 0) return cmp;
      } else if (a.expiryDate && !b.expiryDate) {
        return -1;
      } else if (!a.expiryDate && b.expiryDate) {
        return 1;
      }
      return a.receivedAt.localeCompare(b.receivedAt);
    });

  let needed = roundQty(requestedQty);
  const allocations: BatchAllocation[] = [];
  const deductedMap = new Map<string, number>();

  for (const batch of eligible) {
    if (needed <= 0) break;
    const take = roundQty(Math.min(batch.quantityRemaining, needed));
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      quantity: take,
      unitCost: batch.costPrice,
      expiryDate: batch.expiryDate,
    });
    deductedMap.set(batch.id, take);
    needed = roundQty(needed - take);
  }

  const remainingBatches = batches.map((b) => {
    const taken = deductedMap.get(b.id) ?? 0;
    return taken > 0 ? { ...b, quantityRemaining: roundQty(b.quantityRemaining - taken) } : b;
  });

  const totalCost = roundMoney(
    allocations.reduce((sum, item) => sum + item.quantity * item.unitCost, 0)
  );

  return { allocations, remainingBatches, totalCost, shortfall: needed };
}

export function buildCsvContent(headers: string[], rows: Array<Array<string | number>>): string {
  const escape = (val: string | number) => {
    const raw = String(val ?? '');
    const neutralized =
      typeof val === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    if (
      neutralized.includes(',') ||
      neutralized.includes('"') ||
      neutralized.includes('\n') ||
      neutralized.includes('\r')
    ) {
      return `"${neutralized.replace(/"/g, '""')}"`;
    }
    return neutralized;
  };
  return [headers.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))].join('\n');
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
