import type { AppNotification, NotificationSummary } from '../api/notificationApi';
import type { Product } from '../types';
import { formatQty, isWholeNumberUnit } from './format';

export type NotificationFilterTab = 'all' | 'unread' | 'active' | 'resolved';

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

function isLowStockAlertType(type: string): boolean {
  return type === 'low_stock' || type === 'out_of_stock';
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

export function summarizeNotifications(
  notifications: AppNotification[]
): NotificationSummary {
  let unread = 0;
  let active = 0;
  let critical = 0;
  let warning = 0;
  let resolved = 0;

  for (const note of notifications) {
    if (!note.isRead) unread += 1;
    if (note.status === 'resolved') {
      resolved += 1;
    } else {
      active += 1;
      if (note.severity === 'critical' || note.type === 'out_of_stock') {
        critical += 1;
      } else {
        warning += 1;
      }
    }
  }

  return {
    total: notifications.length,
    unread,
    active,
    critical,
    warning,
    resolved,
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
  } else if (tab === 'active') {
    list = notifications.filter((n) => n.status === 'active');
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
      n.sku.toLowerCase().includes(query)
  );
}

export function formatNotificationStatus(
  status: string,
  type: string,
  severity?: string
): {
  label: string;
  textClass: string;
} {
  if (status === 'resolved') {
    return { label: 'Resolved', textClass: 'text-emerald-700' };
  }
  if (type === 'out_of_stock' || (type === 'low_stock' && severity === 'critical')) {
    return { label: 'Out of stock', textClass: 'text-red-700' };
  }
  if (type === 'expired') {
    return { label: 'Expired', textClass: 'text-red-700' };
  }
  if (type === 'expiring_soon') {
    return { label: 'Expiring soon', textClass: 'text-amber-700' };
  }
  return { label: 'Low stock', textClass: 'text-amber-700' };
}
