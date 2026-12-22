import type {
  PaginationMeta,
  PaymentMethod,
  Sale,
  SaleItem,
  SaleStatus,
  UnitType,
} from '../types';
import { roundMoney } from '../utils/format';
import { apiClient } from './client';

export interface BackendSaleAllocation {
  batchId?: string | { _id?: string; id?: string; batchNumber?: string };
  batchNumber?: string;
  quantity: number;
  unitCost?: number;
  expiryDate?: string;
}

export interface BackendSaleItem {
  productId?: string | { _id?: string; id?: string; name?: string };
  name?: string;
  productName?: string;
  unit?: UnitType;
  quantity: number;
  unitPrice: number;
  costPrice?: number;
  lineTotal?: number;
  lineCost?: number;
  allocations?: BackendSaleAllocation[];
}

export interface BackendSale {
  _id?: string;
  id?: string;
  invoiceNumber?: string;
  soldAt: string;
  paymentMethod?: PaymentMethod;
  status?: SaleStatus;
  items?: BackendSaleItem[];
  subtotal?: number;
  discount?: number;
  totalAmount?: number;
  totalCost?: number;
  estimatedGrossProfit?: number;
  createdBy?: string | { _id?: string; name?: string };
  cancelledAt?: string;
}

export interface CreateSalePayload {
  items: Array<{
    productId: string;
    quantity: number;
    unitPrice?: number;
  }>;
  discount?: number;
  paymentMethod?: PaymentMethod;
  soldAt?: string;
}

export interface SaleListParams {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
  paymentMethod?: PaymentMethod;
  status?: 'all' | SaleStatus;
  sort?: 'soldAt' | '-soldAt' | 'totalAmount' | '-totalAmount' | 'createdAt' | '-createdAt';
}

export interface SalesSummaryTotals {
  salesCount: number;
  subtotal: number;
  discount: number;
  revenue: number;
  cost: number;
  estimatedGrossProfit: number;
}

export interface DailySalesSummaryResponse {
  date: string;
  summary: SalesSummaryTotals;
  byPaymentMethod: Array<{
    paymentMethod: PaymentMethod;
    count: number;
    revenue: number;
  }>;
}

export interface MonthlySalesSummaryResponse {
  month: string;
  summary: SalesSummaryTotals;
  dailyBreakdown: Array<{
    date: string;
    salesCount: number;
    revenue: number;
    cost: number;
    estimatedGrossProfit: number;
  }>;
}

function toIstDateString(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function shortId(id: string): string {
  return id.length > 6 ? id.slice(-6).toUpperCase() : id;
}

function normalizeSaleItem(raw: BackendSaleItem): SaleItem {
  const productId =
    typeof raw.productId === 'object' && raw.productId !== null
      ? raw.productId._id ?? raw.productId.id ?? ''
      : raw.productId ?? '';
  const unitCost = raw.costPrice ?? 0;
  const lineTotal = raw.lineTotal ?? roundMoney(raw.quantity * raw.unitPrice);
  const lineCost = raw.lineCost ?? roundMoney(raw.quantity * unitCost);

  return {
    productId,
    productName:
      raw.name ??
      raw.productName ??
      (typeof raw.productId === 'object' && raw.productId?.name ? raw.productId.name : 'Product'),
    unit: raw.unit ?? 'pcs',
    quantity: raw.quantity,
    unitPrice: raw.unitPrice,
    lineTotal,
    lineCost,
    allocations: (raw.allocations ?? []).map((alloc) => {
      const batchId =
        typeof alloc.batchId === 'object' && alloc.batchId !== null
          ? alloc.batchId._id ?? alloc.batchId.id ?? ''
          : alloc.batchId ?? '';
      const batchNumber =
        alloc.batchNumber ??
        (typeof alloc.batchId === 'object' && alloc.batchId?.batchNumber
          ? alloc.batchId.batchNumber
          : batchId
            ? `#${shortId(batchId)}`
            : 'Batch');
      return {
        batchId,
        batchNumber,
        quantity: alloc.quantity,
        unitCost: alloc.unitCost ?? unitCost,
        expiryDate: alloc.expiryDate,
      };
    }),
  };
}

export function normalizeSale(raw: BackendSale): Sale {
  const id = raw._id ?? raw.id ?? '';
  const totalAmount = raw.totalAmount ?? 0;
  const totalCost = raw.totalCost ?? 0;
  const recordedBy =
    typeof raw.createdBy === 'object' && raw.createdBy !== null
      ? raw.createdBy.name ?? 'Staff'
      : 'Staff';

  return {
    id,
    invoiceNumber: raw.invoiceNumber || `INV-${shortId(id)}`,
    soldAt: raw.soldAt,
    soldDateIST: toIstDateString(raw.soldAt),
    paymentMethod: raw.paymentMethod ?? 'cash',
    status: raw.status ?? 'completed',
    items: (raw.items ?? []).map(normalizeSaleItem),
    subtotal: raw.subtotal ?? totalAmount,
    discount: raw.discount ?? 0,
    totalAmount,
    totalCost,
    estimatedGrossProfit:
      raw.estimatedGrossProfit ?? roundMoney(totalAmount - totalCost),
    recordedBy,
  };
}

export async function createSale(payload: CreateSalePayload): Promise<Sale> {
  const { data } = await apiClient.post<{ sale: BackendSale }>('/sales', payload);
  return normalizeSale(data.sale);
}

export async function listSales(params: SaleListParams = {}): Promise<{
  sales: Sale[];
  pagination: PaginationMeta;
}> {
  const { data } = await apiClient.get<{
    sales: BackendSale[];
    pagination: PaginationMeta;
  }>('/sales', { params });

  return {
    sales: (data.sales ?? []).map(normalizeSale),
    pagination: data.pagination,
  };
}

export async function getSale(id: string): Promise<Sale> {
  const { data } = await apiClient.get<{ sale: BackendSale }>(`/sales/${id}`);
  return normalizeSale(data.sale);
}

export async function cancelSale(id: string): Promise<{ message: string; sale: Sale }> {
  const { data } = await apiClient.post<{ message: string; sale: BackendSale }>(
    `/sales/${id}/cancel`
  );
  return {
    message: data.message,
    sale: normalizeSale(data.sale),
  };
}

export async function getDailySalesSummary(
  date?: string
): Promise<DailySalesSummaryResponse> {
  const { data } = await apiClient.get<DailySalesSummaryResponse>(
    '/sales/summary/daily',
    { params: date ? { date } : undefined }
  );
  return data;
}

export async function getMonthlySalesSummary(
  month?: string
): Promise<MonthlySalesSummaryResponse> {
  const { data } = await apiClient.get<MonthlySalesSummaryResponse>(
    '/sales/summary/monthly',
    { params: month ? { month } : undefined }
  );
  return data;
}
