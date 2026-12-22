import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import {
  INITIAL_PRODUCTS,
  INITIAL_PURCHASES,
  INITIAL_SALES,
  INITIAL_SHOP,
  INITIAL_SUPPLIERS,
  INITIAL_USER,
} from '../data/seed';
import type {
  PaymentMethod,
  Product,
  Purchase,
  Sale,
  Shop,
  Supplier,
  UnitType,
  User,
  UserRole,
} from '../types';
import { isWholeNumberUnit, roundMoney, roundQty, todayInIST } from '../utils/format';
import { allocateBatchesFEFO } from '../utils/inventory';

interface ActionResult {
  ok: boolean;
  error?: string;
}

interface NewProductInput {
  name: string;
  sku: string;
  category: string;
  unit: UnitType;
  trackExpiry: boolean;
  sellingPrice: number;
  costPrice: number;
  reorderLevel: number;
  supplierId?: string;
  openingQuantity?: number;
  openingBatchNumber?: string;
  openingExpiryDate?: string;
}

interface NewSupplierInput {
  name: string;
  phone: string;
  email?: string;
  line: string;
  city: string;
  state: string;
  pincode: string;
  leadTimeDays: number;
}

interface NewSaleInput {
  items: Array<{ productId: string; quantity: number; unitPrice: number }>;
  discount: number;
  paymentMethod: PaymentMethod;
}

interface NewPurchaseInput {
  supplierId: string;
  invoiceNumber?: string;
  purchaseDate: string;
  notes?: string;
  items: Array<{
    productId: string;
    quantity: number;
    costPrice: number;
    batchNumber: string;
    expiryDate?: string;
  }>;
}

interface StoreContextValue {
  user: User;
  shop: Shop;
  products: Product[];
  suppliers: Supplier[];
  sales: Sale[];
  purchases: Purchase[];
  setRolePreview: (role: UserRole) => void;
  updateShop: (updates: Shop) => void;
  addProduct: (input: NewProductInput) => ActionResult;
  updateProduct: (
    id: string,
    updates: Partial<
      Pick<
        Product,
        | 'name'
        | 'sku'
        | 'unit'
        | 'trackExpiry'
        | 'sellingPrice'
        | 'costPrice'
        | 'reorderLevel'
        | 'category'
        | 'supplierId'
      >
    >
  ) => ActionResult;
  deleteProduct: (id: string) => ActionResult;
  addSupplier: (input: NewSupplierInput) => ActionResult;
  updateSupplier: (id: string, input: NewSupplierInput) => ActionResult;
  archiveOrDeleteSupplier: (id: string) => ActionResult;
  restoreSupplier: (id: string) => ActionResult;
  linkProductToSupplier: (supplierId: string, productId: string) => void;
  unlinkProductFromSupplier: (supplierId: string, productId: string) => void;
  recordSale: (input: NewSaleInput) => ActionResult;
  cancelSale: (saleId: string) => ActionResult;
  recordPurchase: (input: NewPurchaseInput) => ActionResult;
  cancelPurchase: (purchaseId: string) => ActionResult;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const [user, setUser] = useState<User>(auth.user ?? INITIAL_USER);
  const [shop, setShop] = useState<Shop>(auth.shop ?? INITIAL_SHOP);
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [suppliers, setSuppliers] = useState<Supplier[]>(INITIAL_SUPPLIERS);
  const [sales, setSales] = useState<Sale[]>(INITIAL_SALES);
  const [purchases, setPurchases] = useState<Purchase[]>(INITIAL_PURCHASES);

  useEffect(() => {
    setUser(auth.user ?? INITIAL_USER);
    setShop(auth.shop ?? INITIAL_SHOP);
    setProducts(INITIAL_PRODUCTS);
    setSuppliers(INITIAL_SUPPLIERS);
    setSales(INITIAL_SALES);
    setPurchases(INITIAL_PURCHASES);
  }, [auth.shopId, auth.user, auth.shop]);

  const setRolePreview = (role: UserRole) => {
    setUser((prev) => ({ ...prev, role }));
  };

  const updateShop = (updates: Shop) => {
    setShop(updates);
    if (auth.isAuthenticated) {
      auth.setShopState(updates);
    }
  };

  const addProduct = (input: NewProductInput): ActionResult => {
    const trimmedName = input.name.trim();
    const trimmedSku = input.sku.trim().toUpperCase();
    if (!trimmedName || !trimmedSku) {
      return { ok: false, error: 'Product name and SKU are required.' };
    }
    if (products.some((p) => p.sku.toLowerCase() === trimmedSku.toLowerCase())) {
      return { ok: false, error: `SKU "${trimmedSku}" already exists.` };
    }
    const openingQty = input.openingQuantity ?? 0;
    const isFractional = !isWholeNumberUnit(input.unit);
    if (openingQty > 0 && input.trackExpiry && !input.openingExpiryDate) {
      return { ok: false, error: 'Expiry date is required for opening stock on expiry-tracked products.' };
    }

    const id = `prod-${Date.now()}`;
    const batches =
      openingQty > 0
        ? [
            {
              id: `bat-${Date.now()}`,
              productId: id,
              batchNumber: input.openingBatchNumber?.trim() || `OPN-${trimmedSku.slice(0, 5)}`,
              quantityRemaining: isFractional ? roundQty(openingQty) : Math.round(openingQty),
              initialQuantity: isFractional ? roundQty(openingQty) : Math.round(openingQty),
              costPrice: roundMoney(input.costPrice),
              expiryDate: input.trackExpiry ? input.openingExpiryDate : undefined,
              receivedAt: todayInIST(),
            },
          ]
        : [];

    const totalStock = batches.reduce((sum, b) => sum + b.quantityRemaining, 0);

    const newProduct: Product = {
      id,
      name: trimmedName,
      sku: trimmedSku,
      category: input.category,
      unit: input.unit,
      isFractional,
      trackExpiry: input.trackExpiry,
      sellingPrice: roundMoney(input.sellingPrice),
      costPrice: roundMoney(input.costPrice),
      stockQuantity: roundQty(totalStock),
      reorderLevel: Math.max(0, input.reorderLevel),
      supplierId: input.supplierId || undefined,
      isActive: true,
      batches,
    };

    setProducts((prev) => [newProduct, ...prev]);

    if (input.supplierId) {
      setSuppliers((prev) =>
        prev.map((s) =>
          s.id === input.supplierId && !s.productIds.includes(id)
            ? { ...s, productIds: [...s.productIds, id] }
            : s
        )
      );
    }

    return { ok: true };
  };

  const updateProduct = (
    id: string,
    updates: Partial<
      Pick<
        Product,
        | 'name'
        | 'sku'
        | 'unit'
        | 'trackExpiry'
        | 'sellingPrice'
        | 'costPrice'
        | 'reorderLevel'
        | 'category'
        | 'supplierId'
      >
    >
  ): ActionResult => {
    const existing = products.find((p) => p.id === id);
    if (!existing) {
      return { ok: false, error: 'Product not found.' };
    }

    const nextSku = updates.sku ? updates.sku.trim().toUpperCase() : existing.sku;
    if (
      products.some(
        (p) => p.id !== id && p.sku.toLowerCase() === nextSku.toLowerCase()
      )
    ) {
      return { ok: false, error: `SKU "${nextSku}" already exists.` };
    }

    const nextUnit = updates.unit ?? existing.unit;
    const nextIsFractional = !isWholeNumberUnit(nextUnit);
    const nextSupplierId =
      'supplierId' in updates ? updates.supplierId || undefined : existing.supplierId;

    setProducts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              ...updates,
              name: updates.name !== undefined ? updates.name.trim() : p.name,
              sku: nextSku,
              unit: nextUnit,
              isFractional: nextIsFractional,
              costPrice:
                updates.costPrice !== undefined ? roundMoney(updates.costPrice) : p.costPrice,
              sellingPrice:
                updates.sellingPrice !== undefined
                  ? roundMoney(updates.sellingPrice)
                  : p.sellingPrice,
              reorderLevel:
                updates.reorderLevel !== undefined
                  ? Math.max(0, updates.reorderLevel)
                  : p.reorderLevel,
              supplierId: nextSupplierId,
            }
          : p
      )
    );

    if ('supplierId' in updates && nextSupplierId !== existing.supplierId) {
      setSuppliers((prev) =>
        prev.map((s) => {
          const filtered = s.productIds.filter((pid) => pid !== id);
          if (nextSupplierId && s.id === nextSupplierId) {
            return { ...s, productIds: [...filtered, id] };
          }
          return filtered.length === s.productIds.length
            ? s
            : { ...s, productIds: filtered };
        })
      );
    }

    return { ok: true };
  };

  const deleteProduct = (id: string): ActionResult => {
    if (user.role !== 'owner') {
      return { ok: false, error: 'Only the shop owner can delete products.' };
    }
    const target = products.find((p) => p.id === id);
    if (!target) {
      return { ok: false, error: 'Product not found.' };
    }

    setProducts((prev) => prev.filter((p) => p.id !== id));
    setSuppliers((prev) =>
      prev.map((s) =>
        s.productIds.includes(id)
          ? { ...s, productIds: s.productIds.filter((pid) => pid !== id) }
          : s
      )
    );

    return { ok: true };
  };

  const addSupplier = (input: NewSupplierInput): ActionResult => {
    if (!input.name.trim()) {
      return { ok: false, error: 'Supplier name is required.' };
    }
    const supplier: Supplier = {
      id: `sup-${Date.now()}`,
      name: input.name.trim(),
      phone: input.phone.trim(),
      email: input.email?.trim() || undefined,
      address: {
        line: input.line.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        pincode: input.pincode.trim(),
      },
      leadTimeDays: Math.max(0, Math.round(input.leadTimeDays)),
      productIds: [],
      isActive: true,
      hasPurchaseHistory: false,
    };
    setSuppliers((prev) => [supplier, ...prev]);
    return { ok: true };
  };

  const updateSupplier = (id: string, input: NewSupplierInput): ActionResult => {
    const existing = suppliers.find((s) => s.id === id);
    if (!existing) {
      return { ok: false, error: 'Supplier not found.' };
    }
    if (!input.name.trim()) {
      return { ok: false, error: 'Supplier name is required.' };
    }
    setSuppliers((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              name: input.name.trim(),
              phone: input.phone.trim(),
              email: input.email?.trim() || undefined,
              address: {
                line: input.line.trim(),
                city: input.city.trim(),
                state: input.state.trim(),
                pincode: input.pincode.trim(),
              },
              leadTimeDays: Math.max(0, Math.round(input.leadTimeDays)),
            }
          : s
      )
    );
    return { ok: true };
  };

  const archiveOrDeleteSupplier = (id: string): ActionResult => {
    if (user.role !== 'owner') {
      return { ok: false, error: 'Only the shop owner can archive or delete suppliers.' };
    }
    const target = suppliers.find((s) => s.id === id);
    if (!target) return { ok: false, error: 'Supplier not found.' };

    setProducts((prev) =>
      prev.map((p) => (p.supplierId === id ? { ...p, supplierId: undefined } : p))
    );

    if (target.hasPurchaseHistory) {
      setSuppliers((prev) =>
        prev.map((s) => (s.id === id ? { ...s, isActive: false, productIds: [] } : s))
      );
    } else {
      setSuppliers((prev) => prev.filter((s) => s.id !== id));
    }
    return { ok: true };
  };

  const restoreSupplier = (id: string): ActionResult => {
    if (user.role !== 'owner') {
      return { ok: false, error: 'Only the shop owner can restore suppliers.' };
    }
    setSuppliers((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isActive: true } : s))
    );
    return { ok: true };
  };

  const linkProductToSupplier = (supplierId: string, productId: string) => {
    setSuppliers((prev) =>
      prev.map((s) => {
        if (s.id === supplierId) {
          return s.productIds.includes(productId)
            ? s
            : { ...s, productIds: [...s.productIds, productId] };
        }
        return { ...s, productIds: s.productIds.filter((pid) => pid !== productId) };
      })
    );
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, supplierId } : p))
    );
  };

  const unlinkProductFromSupplier = (supplierId: string, productId: string) => {
    setSuppliers((prev) =>
      prev.map((s) =>
        s.id === supplierId
          ? { ...s, productIds: s.productIds.filter((pid) => pid !== productId) }
          : s
      )
    );
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId && p.supplierId === supplierId ? { ...p, supplierId: undefined } : p
      )
    );
  };

  const recordSale = (input: NewSaleInput): ActionResult => {
    if (input.items.length === 0) {
      return { ok: false, error: 'Add at least one product to record a sale.' };
    }

    const updatedProductsMap = new Map<string, Product>();
    const saleItems: Sale['items'] = [];

    for (const line of input.items) {
      const product = updatedProductsMap.get(line.productId) ?? products.find((p) => p.id === line.productId);
      if (!product) return { ok: false, error: 'Selected product was not found.' };
      if (line.quantity <= 0) return { ok: false, error: `Quantity for ${product.name} must be greater than 0.` };
      if (!product.isFractional && !Number.isInteger(line.quantity)) {
        return { ok: false, error: `${product.name} uses whole-number units (${product.unit}).` };
      }

      const result = allocateBatchesFEFO(product.batches, line.quantity);
      if (result.shortfall > 0) {
        return {
          ok: false,
          error: `Insufficient non-expired stock for ${product.name} (short by ${result.shortfall} ${product.unit}).`,
        };
      }

      const newStock = roundQty(
        result.remainingBatches.reduce((sum, b) => sum + b.quantityRemaining, 0)
      );
      updatedProductsMap.set(product.id, {
        ...product,
        batches: result.remainingBatches,
        stockQuantity: newStock,
      });

      saleItems.push({
        productId: product.id,
        productName: product.name,
        unit: product.unit,
        quantity: roundQty(line.quantity),
        unitPrice: roundMoney(line.unitPrice),
        lineTotal: roundMoney(line.quantity * line.unitPrice),
        lineCost: result.totalCost,
        allocations: result.allocations,
      });
    }

    const subtotal = roundMoney(saleItems.reduce((sum, item) => sum + item.lineTotal, 0));
    const discount = Math.min(subtotal, Math.max(0, roundMoney(input.discount)));
    const totalAmount = roundMoney(subtotal - discount);
    const totalCost = roundMoney(saleItems.reduce((sum, item) => sum + item.lineCost, 0));
    const nextInvoiceNum = 1043 + sales.length;

    const newSale: Sale = {
      id: `sal-${Date.now()}`,
      invoiceNumber: `INV-2026-${nextInvoiceNum}`,
      soldAt: new Date().toISOString(),
      soldDateIST: todayInIST(),
      paymentMethod: input.paymentMethod,
      status: 'completed',
      items: saleItems,
      subtotal,
      discount,
      totalAmount,
      totalCost,
      estimatedGrossProfit: roundMoney(totalAmount - totalCost),
      recordedBy: user.name,
    };

    setProducts((prev) => prev.map((p) => updatedProductsMap.get(p.id) ?? p));
    setSales((prev) => [newSale, ...prev]);
    return { ok: true };
  };

  const cancelSale = (saleId: string): ActionResult => {
    if (user.role !== 'owner') {
      return { ok: false, error: 'Only the shop owner can cancel a completed sale.' };
    }
    const sale = sales.find((s) => s.id === saleId);
    if (!sale || sale.status === 'cancelled') {
      return { ok: false, error: 'Sale is already cancelled.' };
    }

    setProducts((prev) =>
      prev.map((product) => {
        const matchingItems = sale.items.filter((item) => item.productId === product.id);
        if (matchingItems.length === 0) return product;
        const nextBatches = product.batches.map((batch) => {
          let restoreQty = 0;
          for (const item of matchingItems) {
            for (const alloc of item.allocations) {
              if (alloc.batchId === batch.id) restoreQty += alloc.quantity;
            }
          }
          return restoreQty > 0
            ? { ...batch, quantityRemaining: roundQty(batch.quantityRemaining + restoreQty) }
            : batch;
        });
        return {
          ...product,
          batches: nextBatches,
          stockQuantity: roundQty(nextBatches.reduce((sum, b) => sum + b.quantityRemaining, 0)),
        };
      })
    );

    setSales((prev) => prev.map((s) => (s.id === saleId ? { ...s, status: 'cancelled' } : s)));
    return { ok: true };
  };

  const recordPurchase = (input: NewPurchaseInput): ActionResult => {
    const supplier = suppliers.find((s) => s.id === input.supplierId && s.isActive);
    if (!supplier) return { ok: false, error: 'Select an active supplier.' };
    if (input.items.length === 0) return { ok: false, error: 'Add at least one item to the purchase.' };

    const inv = input.invoiceNumber?.trim();
    if (
      inv &&
      purchases.some(
        (p) =>
          p.supplierId === supplier.id &&
          p.invoiceNumber?.toLowerCase() === inv.toLowerCase()
      )
    ) {
      return { ok: false, error: `Invoice "${inv}" already exists for ${supplier.name}.` };
    }

    const purchaseId = `pur-${Date.now()}`;
    const purchaseItems: Purchase['items'] = [];
    const newBatchesByProduct = new Map<string, { batch: Product['batches'][number]; costPrice: number }>();

    for (const line of input.items) {
      const product = products.find((p) => p.id === line.productId);
      if (!product) return { ok: false, error: 'Product not found.' };
      if (line.quantity <= 0) return { ok: false, error: `Quantity for ${product.name} must be positive.` };
      if (product.trackExpiry && !line.expiryDate) {
        return { ok: false, error: `Expiry date is required for ${product.name}.` };
      }

      const batchNumber = line.batchNumber.trim() || `B-${Date.now().toString().slice(-4)}`;
      const qty = product.isFractional ? roundQty(line.quantity) : Math.round(line.quantity);
      const cost = roundMoney(line.costPrice);

      newBatchesByProduct.set(product.id, {
        costPrice: cost,
        batch: {
          id: `bat-${Date.now()}-${product.id}`,
          productId: product.id,
          batchNumber,
          quantityRemaining: qty,
          initialQuantity: qty,
          costPrice: cost,
          expiryDate: line.expiryDate || undefined,
          receivedAt: input.purchaseDate,
          purchaseId,
        },
      });

      purchaseItems.push({
        productId: product.id,
        productName: product.name,
        unit: product.unit,
        quantity: qty,
        costPrice: cost,
        batchNumber,
        expiryDate: line.expiryDate || undefined,
        lineTotal: roundMoney(qty * cost),
      });
    }

    const totalAmount = roundMoney(purchaseItems.reduce((sum, item) => sum + item.lineTotal, 0));

    setProducts((prev) =>
      prev.map((product) => {
        const entry = newBatchesByProduct.get(product.id);
        if (!entry) return product;
        const nextBatches = [...product.batches, entry.batch];
        return {
          ...product,
          costPrice: entry.costPrice,
          batches: nextBatches,
          stockQuantity: roundQty(nextBatches.reduce((sum, b) => sum + b.quantityRemaining, 0)),
        };
      })
    );

    setSuppliers((prev) =>
      prev.map((s) => (s.id === supplier.id ? { ...s, hasPurchaseHistory: true } : s))
    );

    setPurchases((prev) => [
      {
        id: purchaseId,
        supplierId: supplier.id,
        supplierName: supplier.name,
        invoiceNumber: inv || undefined,
        purchaseDate: input.purchaseDate,
        status: 'received',
        items: purchaseItems,
        totalAmount,
        notes: input.notes?.trim() || undefined,
        createdBy: user.name,
      },
      ...prev,
    ]);

    return { ok: true };
  };

  const cancelPurchase = (purchaseId: string): ActionResult => {
    if (user.role !== 'owner') {
      return { ok: false, error: 'Only the shop owner can cancel a purchase.' };
    }
    const purchase = purchases.find((p) => p.id === purchaseId);
    if (!purchase || purchase.status === 'cancelled') {
      return { ok: false, error: 'Purchase is already cancelled.' };
    }

    for (const product of products) {
      for (const batch of product.batches) {
        if (batch.purchaseId === purchaseId && batch.quantityRemaining < batch.initialQuantity) {
          return {
            ok: false,
            error: `Cannot cancel: stock from batch ${batch.batchNumber} (${product.name}) has already been sold.`,
          };
        }
      }
    }

    setProducts((prev) =>
      prev.map((product) => {
        const remaining = product.batches.filter((b) => b.purchaseId !== purchaseId);
        if (remaining.length === product.batches.length) return product;
        return {
          ...product,
          batches: remaining,
          stockQuantity: roundQty(remaining.reduce((sum, b) => sum + b.quantityRemaining, 0)),
        };
      })
    );

    setPurchases((prev) =>
      prev.map((p) => (p.id === purchaseId ? { ...p, status: 'cancelled' } : p))
    );

    return { ok: true };
  };

  const value = useMemo<StoreContextValue>(
    () => ({
      user,
      shop,
      products,
      suppliers,
      sales,
      purchases,
      setRolePreview,
      updateShop,
      addProduct,
      updateProduct,
      deleteProduct,
      addSupplier,
      updateSupplier,
      archiveOrDeleteSupplier,
      restoreSupplier,
      linkProductToSupplier,
      unlinkProductFromSupplier,
      recordSale,
      cancelSale,
      recordPurchase,
      cancelPurchase,
    }),
    [user, shop, products, suppliers, sales, purchases]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
