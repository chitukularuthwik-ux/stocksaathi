import { apiClient } from './client';

export type NotificationType = 'low_stock' | 'out_of_stock' | 'expiring_soon' | 'expired' | string;
export type NotificationSeverity = 'info' | 'warning' | 'critical' | string;
export type NotificationStatus = 'active' | 'resolved' | string;

export interface AppNotification {
  id: string;
  shopId: string;
  productId: string | null;
  productName: string;
  sku: string;
  unit: string;
  batchId: string | null;
  batchNumber: string;
  expiryDate: string | null;
  daysUntilExpiry: number | null;
  type: NotificationType;
  severity: NotificationSeverity;
  status: NotificationStatus;
  dedupeKey: string;
  title: string;
  message: string;
  stockQuantity: number | null;
  reorderLevel: number | null;
  isRead: boolean;
  readAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationListParams {
  status?: 'all' | 'active' | 'resolved';
  isRead?: boolean;
  type?: NotificationType;
  page?: number;
  limit?: number;
}

export interface NotificationSummary {
  total: number;
  unread: number;
  active: number;
  critical: number;
  warning: number;
  resolved: number;
  lowStock: number;
  expiring7d: number;
  expiring3d: number;
  expired: number;
}

export interface NotificationListResponse {
  notifications: AppNotification[];
  summary: NotificationSummary;
}

export interface SyncNotificationsResult {
  created: number;
  updated: number;
  resolved: number;
  unchanged: number;
  notifications: AppNotification[];
  summary: NotificationSummary;
}

interface RawNotificationProduct {
  _id?: string;
  id?: string;
  name?: string;
  sku?: string;
  unit?: string;
  stockQuantity?: number;
  reorderLevel?: number;
}

interface RawNotificationBatch {
  _id?: string;
  id?: string;
  batchNumber?: string;
  expiryDate?: string | null;
  quantityRemaining?: number;
}

interface RawNotification {
  _id?: string;
  id?: string;
  shopId?: string;
  productId?: string | RawNotificationProduct | null;
  batchId?: string | RawNotificationBatch | null;
  batchNumber?: string;
  expiryDate?: string | null;
  daysUntilExpiry?: number | null;
  productName?: string;
  sku?: string;
  unit?: string;
  type?: string;
  severity?: string;
  status?: string;
  title?: string;
  message?: string;
  stockQuantity?: number | null;
  reorderLevel?: number | null;
  stockAtAlert?: number | null;
  dedupeKey?: string;
  isRead?: boolean;
  read?: boolean;
  readAt?: string | null;
  resolvedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

function buildNotificationTitle(
  productName: string,
  status: string,
  type: string,
  severity: string,
  dedupeKey: string
): string {
  if (status === 'resolved') {
    if (type === 'expired' || type === 'expiring_soon') {
      return `${productName} expiry alert resolved`;
    }
    return `${productName} restocked`;
  }
  if (type === 'expired') return `${productName} batch has expired`;
  if (type === 'expiring_soon') {
    if (severity === 'critical' || dedupeKey.endsWith(':3d')) {
      return `${productName} expiring within 3 days`;
    }
    return `${productName} expiring within 7 days`;
  }
  if (type === 'out_of_stock' || (type === 'low_stock' && severity === 'critical')) {
    return `${productName} is out of stock`;
  }
  if (type === 'reorder_suggestion') return `Reorder suggestion for ${productName}`;
  return `${productName} is running low`;
}

export function normalizeNotification(raw: RawNotification): AppNotification {
  const productObj =
    typeof raw.productId === 'object' && raw.productId !== null ? raw.productId : null;
  const productId = productObj
    ? String(productObj._id ?? productObj.id ?? '') || null
    : typeof raw.productId === 'string' && raw.productId
      ? raw.productId
      : null;

  const batchObj =
    typeof raw.batchId === 'object' && raw.batchId !== null ? raw.batchId : null;
  const batchId = batchObj
    ? String(batchObj._id ?? batchObj.id ?? '') || null
    : typeof raw.batchId === 'string' && raw.batchId
      ? raw.batchId
      : null;

  const productName = String(raw.productName ?? productObj?.name ?? 'Product');
  const rawType = String(raw.type ?? 'low_stock');
  const rawSeverity = String(
    raw.severity ?? (rawType === 'out_of_stock' || rawType === 'expired' ? 'critical' : 'warning')
  );
  const rawStatus = String(raw.status ?? (raw.resolvedAt ? 'resolved' : 'active'));
  const dedupeKey = String(raw.dedupeKey ?? '');
  const isRead = Boolean(raw.isRead ?? raw.read ?? false);

  const stockRaw = raw.stockQuantity ?? raw.stockAtAlert ?? productObj?.stockQuantity;
  const reorderRaw = raw.reorderLevel ?? productObj?.reorderLevel;

  return {
    id: String(raw._id ?? raw.id ?? ''),
    shopId: String(raw.shopId ?? ''),
    productId,
    productName,
    sku: String(raw.sku ?? productObj?.sku ?? ''),
    unit: String(raw.unit ?? productObj?.unit ?? 'pcs'),
    batchId,
    batchNumber: String(raw.batchNumber ?? batchObj?.batchNumber ?? ''),
    expiryDate: raw.expiryDate ?? batchObj?.expiryDate ?? null,
    daysUntilExpiry:
      raw.daysUntilExpiry !== undefined && raw.daysUntilExpiry !== null
        ? Number(raw.daysUntilExpiry)
        : null,
    type: rawType,
    severity: rawSeverity,
    status: rawStatus,
    dedupeKey,
    title: String(
      raw.title ?? buildNotificationTitle(productName, rawStatus, rawType, rawSeverity, dedupeKey)
    ),
    message: String(raw.message ?? ''),
    stockQuantity: stockRaw !== undefined && stockRaw !== null ? Number(stockRaw) : null,
    reorderLevel: reorderRaw !== undefined && reorderRaw !== null ? Number(reorderRaw) : null,
    isRead,
    readAt: raw.readAt ?? null,
    resolvedAt: raw.resolvedAt ?? null,
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
    updatedAt: String(raw.updatedAt ?? raw.createdAt ?? new Date().toISOString()),
  };
}

function buildFallbackSummary(items: AppNotification[]): NotificationSummary {
  let unread = 0;
  let active = 0;
  let critical = 0;
  let warning = 0;
  let resolved = 0;
  let lowStock = 0;
  let expiring7d = 0;
  let expiring3d = 0;
  let expired = 0;

  for (const item of items) {
    if (!item.isRead) unread += 1;
    if (item.status === 'resolved') {
      resolved += 1;
    } else {
      active += 1;
      if (item.severity === 'critical' || item.type === 'out_of_stock' || item.type === 'expired') {
        critical += 1;
      } else {
        warning += 1;
      }
      if (item.type === 'expired') expired += 1;
      else if (item.type === 'expiring_soon') {
        if (item.severity === 'critical' || item.dedupeKey.includes(':3d')) expiring3d += 1;
        else expiring7d += 1;
      } else if (item.type === 'low_stock' || item.type === 'out_of_stock') {
        lowStock += 1;
      }
    }
  }

  return {
    total: items.length,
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

export async function listNotifications(
  params: NotificationListParams = {}
): Promise<NotificationListResponse> {
  const query: Record<string, string | number | boolean> = {};
  if (params.status && params.status !== 'all') query.status = params.status;
  if (typeof params.isRead === 'boolean') query.isRead = params.isRead;
  if (params.type) query.type = params.type;
  if (params.page) query.page = params.page;
  if (params.limit) query.limit = params.limit;

  const { data } = await apiClient.get<{
    notifications?: RawNotification[];
    summary?: Partial<NotificationSummary>;
  }>('/notifications', { params: query });

  const notifications = (data.notifications ?? []).map(normalizeNotification);
  const fallback = buildFallbackSummary(notifications);

  return {
    notifications,
    summary: {
      total: data.summary?.total ?? fallback.total,
      unread: data.summary?.unread ?? fallback.unread,
      active: data.summary?.active ?? fallback.active,
      critical: data.summary?.critical ?? fallback.critical,
      warning: data.summary?.warning ?? fallback.warning,
      resolved: data.summary?.resolved ?? fallback.resolved,
      lowStock: data.summary?.lowStock ?? fallback.lowStock,
      expiring7d: data.summary?.expiring7d ?? fallback.expiring7d,
      expiring3d: data.summary?.expiring3d ?? fallback.expiring3d,
      expired: data.summary?.expired ?? fallback.expired,
    },
  };
}

export async function syncLowStockNotifications(): Promise<SyncNotificationsResult> {
  const { data } = await apiClient.post<{
    created?: number;
    updated?: number;
    resolved?: number;
    unchanged?: number;
    notifications?: RawNotification[];
    summary?: Partial<NotificationSummary>;
  }>('/notifications/sync');

  const notifications = (data.notifications ?? []).map(normalizeNotification);
  const fallback = buildFallbackSummary(notifications);

  return {
    created: Number(data.created ?? 0),
    updated: Number(data.updated ?? 0),
    resolved: Number(data.resolved ?? 0),
    unchanged: Number(data.unchanged ?? 0),
    notifications,
    summary: {
      total: data.summary?.total ?? fallback.total,
      unread: data.summary?.unread ?? fallback.unread,
      active: data.summary?.active ?? fallback.active,
      critical: data.summary?.critical ?? fallback.critical,
      warning: data.summary?.warning ?? fallback.warning,
      resolved: data.summary?.resolved ?? fallback.resolved,
      lowStock: data.summary?.lowStock ?? fallback.lowStock,
      expiring7d: data.summary?.expiring7d ?? fallback.expiring7d,
      expiring3d: data.summary?.expiring3d ?? fallback.expiring3d,
      expired: data.summary?.expired ?? fallback.expired,
    },
  };
}

export async function markNotificationRead(id: string): Promise<AppNotification> {
  const { data } = await apiClient.patch<{
    notification?: RawNotification;
  }>(`/notifications/${encodeURIComponent(id)}/read`);

  if (!data.notification) {
    throw new Error('Notification response was empty.');
  }
  return normalizeNotification(data.notification);
}

export async function markAllNotificationsRead(): Promise<{ updatedCount: number }> {
  const { data } = await apiClient.patch<{ updatedCount?: number }>(
    '/notifications/read-all'
  );
  return { updatedCount: Number(data.updatedCount ?? 0) };
}
