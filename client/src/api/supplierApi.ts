import type { PaginationMeta, Supplier, UnitType } from '../types';
import { apiClient } from './client';

export interface BackendSupplierAddress {
  line?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface BackendSupplier {
  _id?: string;
  id?: string;
  shopId?: string;
  name: string;
  phone?: string;
  email?: string;
  address?: BackendSupplierAddress;
  leadTimeDays?: number;
  notes?: string;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SupplierLinkedProduct {
  id: string;
  name: string;
  sku: string;
  category: string;
  unit: UnitType;
  sellingPrice: number;
  costPrice: number;
  stockQuantity: number;
  isActive: boolean;
}

interface BackendLinkedProduct {
  _id?: string;
  id?: string;
  name: string;
  sku?: string;
  category?: string;
  unit: UnitType;
  sellingPrice: number;
  costPrice?: number;
  stockQuantity?: number;
  isActive?: boolean;
}

export interface SupplierListParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: 'active' | 'archived' | 'all';
  sort?: 'name' | '-name' | 'leadTimeDays' | '-leadTimeDays' | 'createdAt' | '-createdAt';
}

export interface CreateSupplierPayload {
  name: string;
  phone?: string;
  email?: string;
  address?: {
    line?: string;
    city?: string;
    state?: string;
    pincode?: string;
  };
  leadTimeDays?: number;
  notes?: string;
  productIds?: string[];
}

export interface UpdateSupplierPayload {
  name?: string;
  phone?: string | null;
  email?: string | null;
  address?: {
    line?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
  };
  leadTimeDays?: number;
  notes?: string | null;
}

export function normalizeLinkedProduct(raw: BackendLinkedProduct): SupplierLinkedProduct {
  return {
    id: raw._id ?? raw.id ?? '',
    name: raw.name,
    sku: raw.sku ?? '',
    category: raw.category ?? 'General',
    unit: raw.unit,
    sellingPrice: raw.sellingPrice,
    costPrice: raw.costPrice ?? 0,
    stockQuantity: raw.stockQuantity ?? 0,
    isActive: raw.isActive ?? true,
  };
}

export function normalizeSupplier(
  raw: BackendSupplier,
  productIds: string[] = []
): Supplier {
  return {
    id: raw._id ?? raw.id ?? '',
    name: raw.name,
    phone: raw.phone ?? '',
    email: raw.email,
    address: {
      line: raw.address?.line ?? '',
      city: raw.address?.city ?? '',
      state: raw.address?.state ?? '',
      pincode: raw.address?.pincode ?? '',
    },
    leadTimeDays: raw.leadTimeDays ?? 2,
    notes: raw.notes ?? '',
    productIds,
    isActive: raw.isActive ?? true,
    hasPurchaseHistory: false,
  };
}

export async function listSuppliers(params: SupplierListParams = {}): Promise<{
  suppliers: Supplier[];
  pagination: PaginationMeta;
}> {
  const { data } = await apiClient.get<{
    suppliers: BackendSupplier[];
    pagination: PaginationMeta;
  }>('/suppliers', { params });

  return {
    suppliers: (data.suppliers ?? []).map((s) => normalizeSupplier(s)),
    pagination: data.pagination,
  };
}

export async function getSupplier(id: string): Promise<{
  supplier: Supplier;
  products: SupplierLinkedProduct[];
}> {
  const { data } = await apiClient.get<{
    supplier: BackendSupplier;
    products: BackendLinkedProduct[];
  }>(`/suppliers/${id}`);

  const products = (data.products ?? []).map(normalizeLinkedProduct);
  return {
    supplier: normalizeSupplier(
      data.supplier,
      products.map((p) => p.id)
    ),
    products,
  };
}

export async function createSupplier(payload: CreateSupplierPayload): Promise<{
  supplier: Supplier;
  products: SupplierLinkedProduct[];
}> {
  const { data } = await apiClient.post<{
    supplier: BackendSupplier;
    products: BackendLinkedProduct[];
  }>('/suppliers', payload);

  const products = (data.products ?? []).map(normalizeLinkedProduct);
  return {
    supplier: normalizeSupplier(
      data.supplier,
      products.map((p) => p.id)
    ),
    products,
  };
}

export async function updateSupplier(
  id: string,
  payload: UpdateSupplierPayload
): Promise<Supplier> {
  const { data } = await apiClient.patch<{ supplier: BackendSupplier }>(
    `/suppliers/${id}`,
    payload
  );
  return normalizeSupplier(data.supplier);
}

export async function deleteSupplier(id: string): Promise<{
  message: string;
  deleted: boolean;
  archived: boolean;
}> {
  const { data } = await apiClient.delete<{
    message: string;
    deleted: boolean;
    archived: boolean;
  }>(`/suppliers/${id}`);
  return data;
}

export async function restoreSupplier(id: string): Promise<Supplier> {
  const { data } = await apiClient.post<{ supplier: BackendSupplier }>(
    `/suppliers/${id}/restore`
  );
  return normalizeSupplier(data.supplier);
}

export async function associateSupplierProducts(
  id: string,
  productIds: string[]
): Promise<{ supplier: Supplier; products: SupplierLinkedProduct[] }> {
  const { data } = await apiClient.post<{
    supplier: BackendSupplier;
    products: BackendLinkedProduct[];
  }>(`/suppliers/${id}/products`, { productIds });

  const products = (data.products ?? []).map(normalizeLinkedProduct);
  return {
    supplier: normalizeSupplier(
      data.supplier,
      products.map((p) => p.id)
    ),
    products,
  };
}

export async function dissociateSupplierProduct(
  supplierId: string,
  productId: string
): Promise<{ message: string; productId: string }> {
  const { data } = await apiClient.delete<{
    message: string;
    productId: string;
  }>(`/suppliers/${supplierId}/products/${productId}`);
  return data;
}
