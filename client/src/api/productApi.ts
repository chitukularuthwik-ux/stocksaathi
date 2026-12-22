import type { Batch, PaginationMeta, Product, UnitType } from '../types';
import { isWholeNumberUnit } from '../utils/format';
import { apiClient } from './client';

export interface BackendBatch {
  id?: string;
  _id?: string;
  batchNumber?: string | null;
  quantityReceived: number;
  quantityRemaining: number;
  costPrice: number;
  expiryDate?: string | null;
  isExpired?: boolean;
  receivedAt: string;
}

export interface BackendProduct {
  _id?: string;
  id?: string;
  shopId?: string;
  name: string;
  sku?: string;
  barcode?: string;
  category?: string;
  unit: UnitType;
  sellingPrice: number;
  costPrice?: number;
  reorderLevel?: number;
  stockQuantity?: number;
  supplierId?: string;
  trackExpiry?: boolean;
  isActive?: boolean;
}

export interface ProductInventory {
  availableQuantity: number;
  expiredQuantity: number;
  batchCount: number;
  batches: Batch[];
}

export interface ProductListParams {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  lowStock?: boolean;
  status?: 'active' | 'archived' | 'all';
  sort?:
    | 'name'
    | '-name'
    | 'sellingPrice'
    | '-sellingPrice'
    | 'stockQuantity'
    | '-stockQuantity'
    | 'createdAt'
    | '-createdAt';
}

export interface CreateProductPayload {
  name: string;
  sku?: string;
  barcode?: string;
  category?: string;
  unit: UnitType;
  sellingPrice: number;
  costPrice?: number;
  reorderLevel?: number;
  trackExpiry?: boolean;
  openingStock?: {
    quantity: number;
    costPrice?: number;
    expiryDate?: string;
    batchNumber?: string;
  };
}

export interface UpdateProductPayload {
  name?: string;
  sku?: string | null;
  barcode?: string | null;
  category?: string;
  unit?: UnitType;
  sellingPrice?: number;
  costPrice?: number;
  reorderLevel?: number;
  trackExpiry?: boolean;
}

export interface AddBatchPayload {
  quantity: number;
  costPrice?: number;
  expiryDate?: string;
  batchNumber?: string;
  receivedAt?: string;
}

function toIsoDateOnly(value?: string | null): string | undefined {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return value.slice(0, 10);
}

export function normalizeBatch(raw: BackendBatch, productId: string): Batch {
  return {
    id: raw.id ?? raw._id ?? '',
    productId,
    batchNumber: raw.batchNumber || '—',
    quantityRemaining: raw.quantityRemaining,
    initialQuantity: raw.quantityReceived,
    costPrice: raw.costPrice,
    expiryDate: toIsoDateOnly(raw.expiryDate),
    receivedAt: toIsoDateOnly(raw.receivedAt) ?? '',
    isExpired: Boolean(raw.isExpired),
  };
}

export function normalizeProduct(raw: BackendProduct, batches: Batch[] = []): Product {
  const id = raw._id ?? raw.id ?? '';
  return {
    id,
    name: raw.name,
    sku: raw.sku ?? '',
    barcode: raw.barcode,
    category: raw.category ?? 'General',
    unit: raw.unit,
    isFractional: !isWholeNumberUnit(raw.unit),
    trackExpiry: Boolean(raw.trackExpiry),
    sellingPrice: raw.sellingPrice,
    costPrice: raw.costPrice ?? 0,
    stockQuantity: raw.stockQuantity ?? 0,
    reorderLevel: raw.reorderLevel ?? 0,
    supplierId: raw.supplierId,
    isActive: raw.isActive ?? true,
    batches,
  };
}

function normalizeInventory(
  raw: {
    availableQuantity: number;
    expiredQuantity: number;
    batchCount: number;
    batches: BackendBatch[];
  },
  productId: string
): ProductInventory {
  return {
    availableQuantity: raw.availableQuantity,
    expiredQuantity: raw.expiredQuantity,
    batchCount: raw.batchCount,
    batches: (raw.batches ?? []).map((b) => normalizeBatch(b, productId)),
  };
}

export async function listProducts(params: ProductListParams = {}): Promise<{
  products: Product[];
  pagination: PaginationMeta;
}> {
  const { data } = await apiClient.get<{
    products: BackendProduct[];
    pagination: PaginationMeta;
  }>('/products', { params });

  return {
    products: data.products.map((p) => normalizeProduct(p)),
    pagination: data.pagination,
  };
}

export async function listProductCategories(): Promise<string[]> {
  const { data } = await apiClient.get<{ categories: string[] }>('/products/categories');
  return data.categories;
}

export async function getProduct(id: string): Promise<{
  product: Product;
  inventory: ProductInventory;
}> {
  const { data } = await apiClient.get<{
    product: BackendProduct;
    inventory: {
      availableQuantity: number;
      expiredQuantity: number;
      batchCount: number;
      batches: BackendBatch[];
    };
  }>(`/products/${id}`);

  const productId = data.product._id ?? data.product.id ?? id;
  const inventory = normalizeInventory(data.inventory, productId);
  return {
    product: normalizeProduct(data.product, inventory.batches),
    inventory,
  };
}

export async function createProduct(payload: CreateProductPayload): Promise<{
  product: Product;
  inventory: ProductInventory;
}> {
  const { data } = await apiClient.post<{
    product: BackendProduct;
    inventory: {
      availableQuantity: number;
      expiredQuantity: number;
      batchCount: number;
      batches: BackendBatch[];
    };
  }>('/products', payload);

  const productId = data.product._id ?? data.product.id ?? '';
  const inventory = normalizeInventory(data.inventory, productId);
  return {
    product: normalizeProduct(data.product, inventory.batches),
    inventory,
  };
}

export async function updateProduct(
  id: string,
  payload: UpdateProductPayload
): Promise<Product> {
  const { data } = await apiClient.patch<{ product: BackendProduct }>(`/products/${id}`, payload);
  return normalizeProduct(data.product);
}

export async function deleteProduct(id: string): Promise<{
  message: string;
  deleted: boolean;
  archived: boolean;
}> {
  const { data } = await apiClient.delete<{
    message: string;
    deleted: boolean;
    archived: boolean;
  }>(`/products/${id}`);
  return data;
}

export async function restoreProduct(id: string): Promise<Product> {
  const { data } = await apiClient.post<{ product: BackendProduct }>(`/products/${id}/restore`);
  return normalizeProduct(data.product);
}

export async function addProductBatch(
  id: string,
  payload: AddBatchPayload
): Promise<{ batch: Batch; product: Product }> {
  const { data } = await apiClient.post<{
    batch: BackendBatch;
    product: BackendProduct;
  }>(`/products/${id}/batches`, payload);

  const productId = data.product._id ?? data.product.id ?? id;
  return {
    batch: normalizeBatch(data.batch, productId),
    product: normalizeProduct(data.product),
  };
}
