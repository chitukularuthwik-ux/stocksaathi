export type UserRole = 'owner' | 'staff';

export type UnitType = 'pcs' | 'kg' | 'g' | 'l' | 'ml' | 'pack' | 'dozen' | 'box';

export type PaymentMethod = 'cash' | 'upi' | 'card';

export type SaleStatus = 'completed' | 'cancelled';

export type PurchaseStatus = 'received' | 'cancelled';

export interface Address {
  line: string;
  city: string;
  state: string;
  pincode: string;
}

export interface Shop {
  id: string;
  name: string;
  gstin?: string;
  phone: string;
  email: string;
  address: Address;
  currency: 'INR';
  timezone: 'Asia/Kolkata';
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  avatarUrl: string;
}

export interface Batch {
  id: string;
  productId: string;
  batchNumber: string;
  quantityRemaining: number;
  initialQuantity: number;
  costPrice: number;
  expiryDate?: string; // YYYY-MM-DD
  receivedAt: string; // YYYY-MM-DD
  purchaseId?: string;
  isExpired?: boolean;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  category: string;
  unit: UnitType;
  isFractional: boolean;
  trackExpiry: boolean;
  sellingPrice: number;
  costPrice: number;
  stockQuantity: number;
  reorderLevel: number;
  supplierId?: string;
  isActive: boolean;
  batches: Batch[];
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address: Address;
  leadTimeDays: number;
  notes?: string;
  productIds: string[];
  isActive: boolean;
  hasPurchaseHistory: boolean;
}

export interface BatchAllocation {
  batchId: string;
  batchNumber: string;
  quantity: number;
  unitCost: number;
  expiryDate?: string;
}

export interface SaleItem {
  productId: string;
  productName: string;
  unit: UnitType;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  lineCost: number;
  allocations: BatchAllocation[];
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  soldAt: string; // ISO string or YYYY-MM-DDTHH:mm
  soldDateIST: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  status: SaleStatus;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  totalCost: number;
  estimatedGrossProfit: number;
  recordedBy: string;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  unit: UnitType;
  quantity: number;
  costPrice: number;
  batchNumber: string;
  expiryDate?: string;
  lineTotal: number;
}

export interface Purchase {
  id: string;
  supplierId: string;
  supplierName: string;
  invoiceNumber?: string;
  purchaseDate: string; // YYYY-MM-DD
  status: PurchaseStatus;
  items: PurchaseItem[];
  totalAmount: number;
  notes?: string;
  createdBy: string;
}

export interface DailySalesPoint {
  date: string; // YYYY-MM-DD
  label: string; // e.g., "13 Dec"
  revenue: number;
  profit: number;
  salesCount: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}
