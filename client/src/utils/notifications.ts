import type { AppNotification, NotificationSummary } from '../api/notificationApi';
import type { Product } from '../types';
import { formatQty, isWholeNumberUnit } from './format';
import { daysUntilExpiry } from './inventory';

export type NotificationFilterTab =
  | 'all'
  | 'unread'
  | 'low_stock'
  | 'expiring_7d'
  | 'expiring_3d'
  | 'expired'
  | 'resolved';

export interface NotificationDraft {
  shopId: string;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  type: 'low_stock';
  severity: 'warning' | 'critical';
  dedupeKey: string;
  title: string;
  message: string;
  stockQuantity: number;
  reorderLevel: number;
}

export interface LowStockEvaluationResult {
  toCreate: NotificationDraft[];
  toUpdate: Array<{ id: string; changes: NotificationDraft }>;
  toResolve: Array<{ id: string; resolvedStock: number; resolvedMessage: string }>;
  unchangedIds: string[];
}

export interface BatchForExpiryAlert {
  id: string;
  shopId: string;
  productId: string;
  productName: string;
  unit: string;
  batchNumber?: string;
  quantityRemaining: number;
  expiryDate?: string | null;
}

export interface ExpiryNotificationDraft {
  shopId: string;
  productId: string;
  batchId: string;
  type: 'expiring_soon' | 'expired';
  severity: 'warning' | 'critical';
  window: '7d' | '3d' | 'expired';
  dedupeKey: string;
  message: string;
}

export interface ExpiryEvaluationResult {
  toCreate: ExpiryNotificationDraft[];
  toResolve: Array<{ id: string; resolvedMessage: string }>;
  unchangedIds: string[];
}

function isLowStockAlertType(type: string): boolean {
  return type === 'low_stock' || type === 'out_of_stock';
}

function isExpiryAlertType(type: string): boolean {
  return type === 'expiring_soon' || type === 'expired';
}

function buildAlertDraft(
  shopId: string,
  product: Pick<
    Product,
    'id' | 'name' | 'sku' | 'unit' | 'stockQuantity' | 'reorderLevel'
  >
): NotificationDraft | null {
  if (product.stockQuantity > product.reorderLevel) return null;
  if (product.reorderLevel <= 0 && product.stockQuantity > 0) return null;

  const isOut = product.stockQuantity <= 0;
  const fractional = !isWholeNumberUnit(product.unit);
  const stockLabel = formatQty(Math.max(0, product.stockQuantity), product.unit, fractional);
  const reorderLabel = formatQty(product.reorderLevel, product.unit, fractional);

  return {
    shopId,
    productId: product.id,
    productName: product.name,
    sku: product.sku || '',
    unit: product.unit,
    type: 'low_stock',
    severity: isOut ? 'critical' : 'warning',
    dedupeKey: `low_stock:${product.id}:active`,
    title: isOut ? `${product.name} is out of stock` : `${product.name} is running low`,
    message: (
      isOut
        ? `0 ${product.unit} remaining (reorder level: ${reorderLabel}). Restock immediately to avoid missed sales.`
        : `${stockLabel} remaining, at or below the reorder level of ${reorderLabel}.`
    ).slice(0, 300),
    stockQuantity: Math.max(0, product.stockQuantity),
    reorderLevel: product.reorderLevel,
  };
}

export function evaluateLowStockAlerts(
  shopId: string,
  products: Array<
    Pick<
      Product,
      'id' | 'name' | 'sku' | 'unit' | 'stockQuantity' | 'reorderLevel' | 'isActive'
    >
  >,
  existingNotifications: AppNotification[]
): LowStockEvaluationResult {
  const activeByProduct = new Map<string, AppNotification>();
  for (const note of existingNotifications) {
    if (note.shopId !== shopId) continue;
    if (note.status !== 'active' || !isLowStockAlertType(note.type)) continue;
    if (!note.productId) continue;
    if (!activeByProduct.has(note.productId)) {
      activeByProduct.set(note.productId, note);
    }
  }

  const toCreate: NotificationDraft[] = [];
  const toUpdate: Array<{ id: string; changes: NotificationDraft }> = [];
  const toResolve: Array<{ id: string; resolvedStock: number; resolvedMessage: string }> = [];
  const unchangedIds: string[] = [];

  for (const product of products) {
    const existing = activeByProduct.get(product.id);
    if (existing) {
      activeByProduct.delete(product.id);
    }

    if (!product.isActive) {
      if (existing) {
        toResolve.push({
          id: existing.id,
          resolvedStock: Math.max(0, product.stockQuantity),
          resolvedMessage: `${product.name} is inactive, so this alert was resolved.`.slice(0, 300),
        });
      }
      continue;
    }

    const draft = buildAlertDraft(shopId, product);

    if (!draft) {
      if (existing) {
        const fractional = !isWholeNumberUnit(product.unit);
        const stockLabel = formatQty(product.stockQuantity, product.unit, fractional);
        const reorderLabel = formatQty(product.reorderLevel, product.unit, fractional);
        toResolve.push({
          id: existing.id,
          resolvedStock: product.stockQuantity,
          resolvedMessage: `Stock replenished to ${stockLabel} (above reorder level of ${reorderLabel}).`.slice(0, 300),
        });
      }
      continue;
    }

    if (!existing) {
      toCreate.push(draft);
      continue;
    }

    const changed =
      existing.type !== draft.type ||
      existing.severity !== draft.severity ||
      existing.message !== draft.message ||
      existing.stockQuantity !== draft.stockQuantity ||
      existing.reorderLevel !== draft.reorderLevel;

    if (changed) {
      toUpdate.push({ id: existing.id, changes: draft });
    } else {
      unchangedIds.push(existing.id);
    }
  }

  return { toCreate, toUpdate, toResolve, unchangedIds };
}

export function classifyBatchExpiryWindow(
  daysLeft: number
): 'expired' | '3d' | '7d' | null {
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= 3) return '3d';
  if (daysLeft <= 7) return '7d';
  return null;
}

export function evaluateExpiryAlerts(
  shopId: string,
  batches: BatchForExpiryAlert[],
  existingNotifications: AppNotification[],
  referenceDateIST: string
): ExpiryEvaluationResult {
  const activeByBatch = new Map<string, AppNotification[]>();
  for (const note of existingNotifications) {
    if (note.shopId !== shopId) continue;
    if (note.status !== 'active' || !isExpiryAlertType(note.type)) continue;
    if (!note.batchId) continue;
    const list = activeByBatch.get(note.batchId) ?? [];
    list.push(note);
    activeByBatch.set(note.batchId, list);
  }

  const toCreate: ExpiryNotificationDraft[] = [];
  const toResolve: Array<{ id: string; resolvedMessage: string }> = [];
  const unchangedIds: string[] = [];

  for (const batch of batches) {
    if (batch.shopId !== shopId) continue;
    const existingList = activeByBatch.get(batch.id) ?? [];
    activeByBatch.delete(batch.id);

    const daysLeft = batch.expiryDate ? daysUntilExpiry(batch.expiryDate, referenceDateIST) : null;
    const window = daysLeft !== null && batch.quantityRemaining > 0 ? classifyBatchExpiryWindow(daysLeft) : null;

    if (!window) {
      for (const note of existingList) {
        toResolve.push({
          id: note.id,
          resolvedMessage:
            batch.quantityRemaining <= 0
              ? `Batch ${batch.batchNumber || batch.id.slice(-6)} has no remaining stock.`
              : `Batch ${batch.batchNumber || batch.id.slice(-6)} expiry date is now more than 7 days away.`,
        });
      }
      continue;
    }

    const dedupeKey =
      window === 'expired'
        ? `expired:${batch.id}`
        : `expiring_soon:${batch.id}:${window}`;
    const type: 'expiring_soon' | 'expired' = window === 'expired' ? 'expired' : 'expiring_soon';
    const severity: 'warning' | 'critical' = window === '7d' ? 'warning' : 'critical';

    const alreadyMatching = existingList.find((n) => n.dedupeKey === dedupeKey);
    for (const note of existingList) {
      if (note.dedupeKey !== dedupeKey) {
        toResolve.push({
          id: note.id,
          resolvedMessage:
            window === 'expired'
              ? `Superseded by expired batch alert.`
              : `Superseded by ${window === '3d' ? '3-day' : '7-day'} expiry alert.`,
        });
      }
    }

    if (alreadyMatching) {
      unchangedIds.push(alreadyMatching.id);
      continue;
    }

    const fractional = !isWholeNumberUnit(batch.unit);
    const qtyLabel = formatQty(batch.quantityRemaining, batch.unit, fractional);
    const batchLabel = batch.batchNumber ? `batch ${batch.batchNumber}` : 'batch';

    let message: string;
    if (window === 'expired') {
      const overdue = Math.abs(daysLeft ?? 0);
      message = `${batch.productName} (${batchLabel}, ${qtyLabel}) expired ${overdue} ${overdue === 1 ? 'day' : 'days'} ago. Blocked from normal sales — remove immediately.`;
    } else if ((daysLeft ?? 0) === 0) {
      message = `${batch.productName} (${batchLabel}, ${qtyLabel}) expires today. Prioritize FEFO sale or inspect before closing.`;
    } else {
      message = `${batch.productName} (${batchLabel}, ${qtyLabel}) expires in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}. Prioritize selling this batch first.`;
    }

    toCreate.push({
      shopId,
      productId: batch.productId,
      batchId: batch.id,
      type,
      severity,
      window,
      dedupeKey,
      message: message.slice(0, 300),
    });
  }

  return { toCreate, toResolve, unchangedIds };
}

export function isThreeDayExpiryAlert(note: AppNotification): boolean {
  return (
    note.status === 'active' &&
    note.type === 'expiring_soon' &&
    (note.severity === 'critical' || note.dedupeKey.endsWith(':3d'))
  );
}

export function isSevenDayExpiryAlert(note: AppNotification): boolean {
  return (
    note.status === 'active' &&
    note.type === 'expiring_soon' &&
    !isThreeDayExpiryAlert(note)
  );
}

export function summarizeNotifications(
  notifications: AppNotification[]
): NotificationSummary {
  let unread = 0;
  let active = 0;
  let critical = 0;
  let warning = 0;
  let resolved = 0;
  let lowStock = 0;
  let expiring7d = 0;
  let expiring3d = 0;
  let expired = 0;

  for (const note of notifications) {
    if (!note.isRead) unread += 1;
    if (note.status === 'resolved') {
      resolved += 1;
    } else {
      active += 1;
      if (note.severity === 'critical' || note.type === 'out_of_stock' || note.type === 'expired') {
        critical += 1;
      } else {
        warning += 1;
      }
      if (note.type === 'expired') expired += 1;
      else if (isThreeDayExpiryAlert(note)) expiring3d += 1;
      else if (isSevenDayExpiryAlert(note)) expiring7d += 1;
      else if (note.type === 'low_stock' || note.type === 'out_of_stock') lowStock += 1;
    }
  }

  return {
    total: notifications.length,
    unread,
    active,
    critical,
    warning,
    resolved,
    lowStock,
    expiring7d,
    expiring3d,
    expired,
  };
}

export function filterNotifications(
  notifications: AppNotification[],
  tab: NotificationFilterTab,
  search: string
): AppNotification[] {
  let list = notifications;
  if (tab === 'unread') {
    list = notifications.filter((n) => !n.isRead);
  } else if (tab === 'low_stock') {
    list = notifications.filter(
      (n) => n.status === 'active' && isLowStockAlertType(n.type)
    );
  } else if (tab === 'expiring_7d') {
    list = notifications.filter(
      (n) => n.status === 'active' && n.type === 'expiring_soon'
    );
  } else if (tab === 'expiring_3d') {
    list = notifications.filter((n) => isThreeDayExpiryAlert(n));
  } else if (tab === 'expired') {
    list = notifications.filter(
      (n) => n.status === 'active' && n.type === 'expired'
    );
  } else if (tab === 'resolved') {
    list = notifications.filter((n) => n.status === 'resolved');
  }

  const query = search.trim().toLowerCase();
  if (!query) return list;

  return list.filter(
    (n) =>
      n.title.toLowerCase().includes(query) ||
      n.message.toLowerCase().includes(query) ||
      n.productName.toLowerCase().includes(query) ||
      n.sku.toLowerCase().includes(query) ||
      n.batchNumber.toLowerCase().includes(query)
  );
}

export function formatNotificationStatus(
  status: string,
  type: string,
  severity?: string,
  dedupeKey?: string
): {
  label: string;
  textClass: string;
} {
  if (status === 'resolved') {
    return { label: 'Resolved', textClass: 'text-emerald-700' };
  }
  if (type === 'expired') {
    return { label: 'Expired', textClass: 'text-red-700' };
  }
  if (type === 'expiring_soon') {
    if (severity === 'critical' || (dedupeKey && dedupeKey.endsWith(':3d'))) {
      return { label: 'Expiring ≤3d', textClass: 'text-red-700' };
    }
    return { label: 'Expiring ≤7d', textClass: 'text-amber-700' };
  }
  if (type === 'out_of_stock' || (type === 'low_stock' && severity === 'critical')) {
    return { label: 'Out of stock', textClass: 'text-red-700' };
  }
  return { label: 'Low stock', textClass: 'text-amber-700' };
}
