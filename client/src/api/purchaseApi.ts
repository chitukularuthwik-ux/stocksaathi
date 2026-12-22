import type {
  Batch,
  PaginationMeta,
  Purchase,
  PurchaseItem,
  PurchaseStatus,
  UnitType,
} from '../types';
import { roundMoney } from '../utils/format';
import { apiClient } from './client';
import { normalizeBatch, type BackendBatch } from './productApi';

export interface BackendPurchaseItem {
  productId?: string | { _id?: string; id?: string; name?: string; sku?: string; unit?: UnitType };
  name?: string;
  productName?: string;
  unit?: UnitType;
  quantity: number;
  costPrice: number;
  batchNumber?: string;
  expiryDate?: string;
  lineTotal?: number;
}

export interface BackendPurchase {
  _id?: string;
  id?: string;
  supplierId?: string | { _id?: string; id?: string; name?: string; phone?: string; email?: string };
  invoiceNumber?: string;
  purchaseDate: string;
  status?: PurchaseStatus;
  items?: BackendPurchaseItem[];
  totalAmount?: number;
  notes?: string;
  createdBy?: string | { _id?: string; name?: string };
}

export interface CreatePurchasePayload {
  supplierId: string;
  invoiceNumber?: string;
  purchaseDate?: string;
  notes?: string;
  items: Array<{
    productId: string;
    quantity: number;
    costPrice: number;
    batchNumber?: string;
    expiryDate?: string;
  }>;
}

export interface PurchaseListParams {
  page?: number;
  limit?: number;
  supplierId?: string;
  from?: string;
  to?: string;
  status?: 'all' | PurchaseStatus;
  sort?:
    | 'purchaseDate'
    | '-purchaseDate'
    | 'totalAmount'
    | '-totalAmount'
    | 'createdAt'
    | '-createdAt';
}

function toIsoDateOnly(value?: string | null): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return value.slice(0, 10);
}

function normalizePurchaseItem(raw: BackendPurchaseItem): PurchaseItem {
  const populated =
    typeof raw.productId === 'object' && raw.productId !== null ? raw.productId : null;
  const productId = populated
    ? populated._id ?? populated.id ?? ''
    : (raw.productId as string | undefined) ?? '';

  return {
    productId,
    productName: raw.name ?? raw.productName ?? populated?.name ?? 'Product',
    unit: raw.unit ?? populated?.unit ?? 'pcs',
    quantity: raw.quantity,
    costPrice: raw.costPrice,
    batchNumber: raw.batchNumber || '—',
    expiryDate: raw.expiryDate ? toIsoDateOnly(raw.expiryDate) : undefined,
    lineTotal: raw.lineTotal ?? roundMoney(raw.quantity * raw.costPrice),
  };
}

export function normalizePurchase(raw: BackendPurchase): Purchase {
  const supplierObj =
    typeof raw.supplierId === 'object' && raw.supplierId !== null ? raw.supplierId : null;
  const supplierId = supplierObj
    ? supplierObj._id ?? supplierObj.id ?? ''
    : (raw.supplierId as string | undefined) ?? '';
  const items = (raw.items ?? []).map(normalizePurchaseItem);
  const totalAmount =
    raw.totalAmount ?? roundMoney(items.reduce((sum, i) => sum + i.lineTotal, 0));

  return {
    id: raw._id ?? raw.id ?? '',
    supplierId,
    supplierName: supplierObj?.name ?? 'Supplier',
    invoiceNumber: raw.invoiceNumber,
    purchaseDate: toIsoDateOnly(raw.purchaseDate),
    status: raw.status ?? 'received',
    items,
    totalAmount,
    notes: raw.notes,
    createdBy:
      typeof raw.createdBy === 'object' && raw.createdBy !== null
        ? raw.createdBy.name ?? 'Staff'
        : 'Staff',
  };
}

export async function createPurchase(payload: CreatePurchasePayload): Promise<{
  purchase: Purchase;
  batches: Batch[];
}> {
  const { data } = await apiClient.post<{
    purchase: BackendPurchase;
    batches: Array<BackendBatch & { productId?: string }>;
  }>('/purchases', payload);

  return {
    purchase: normalizePurchase(data.purchase),
    batches: (data.batches ?? []).map((b) => normalizeBatch(b, b.productId ?? '')),
  };
}

export async function listPurchases(params: PurchaseListParams = {}): Promise<{
  purchases: Purchase[];
  pagination: PaginationMeta;
}> {
  const { data } = await apiClient.get<{
    purchases: BackendPurchase[];
    pagination: PaginationMeta;
  }>('/purchases', { params });

  return {
    purchases: (data.purchases ?? []).map(normalizePurchase),
    pagination: data.pagination,
  };
}

export async function getPurchase(id: string): Promise<{
  purchase: Purchase;
  batches: Batch[];
}> {
  const { data } = await apiClient.get<{
    purchase: BackendPurchase;
    batches: Array<BackendBatch & { productId?: string }>;
  }>(`/purchases/${id}`);

  return {
    purchase: normalizePurchase(data.purchase),
    batches: (data.batches ?? []).map((b) => normalizeBatch(b, b.productId ?? '')),
  };
}

export async function cancelPurchase(id: string): Promise<{
  message: string;
  purchase: Purchase;
}> {
  const { data } = await apiClient.post<{
    message: string;
    purchase: BackendPurchase;
  }>(`/purchases/${id}/cancel`);

  return {
    message: data.message,
    purchase: normalizePurchase(data.purchase),
  };
}
