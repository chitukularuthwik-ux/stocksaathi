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

interface RawNotification {
  _id?: string;
  id?: string;
  shopId?: string;
  productId?: string | RawNotificationProduct | null;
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
  severity: string
): string {
  if (status === 'resolved') return `${productName} restocked`;
  if (type === 'out_of_stock' || (type === 'low_stock' && severity === 'critical')) {
    return `${productName} is out of stock`;
  }
  if (type === 'expired') return `${productName} has expired`;
  if (type === 'expiring_soon') return `${productName} expiring soon`;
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

  const productName = String(raw.productName ?? productObj?.name ?? 'Product');
  const rawType = String(raw.type ?? 'low_stock');
  const rawSeverity = String(
    raw.severity ?? (rawType === 'out_of_stock' || rawType === 'expired' ? 'critical' : 'warning')
  );
  const rawStatus = String(raw.status ?? (raw.resolvedAt ? 'resolved' : 'active'));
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
    type: rawType,
    severity: rawSeverity,
    status: rawStatus,
    dedupeKey: String(raw.dedupeKey ?? ''),
    title: String(
      raw.title ?? buildNotificationTitle(productName, rawStatus, rawType, rawSeverity)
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

  for (const item of items) {
    if (!item.isRead) unread += 1;
    if (item.status === 'resolved') {
      resolved += 1;
    } else {
      active += 1;
      if (item.severity === 'critical' || item.type === 'out_of_stock') critical += 1;
      else warning += 1;
    }
  }

  return { total: items.length, unread, active, critical, warning, resolved };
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
