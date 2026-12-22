import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Link2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { extractApiError } from '../api/client';
import { listProducts } from '../api/productApi';
import {
  associateSupplierProducts,
  createSupplier,
  deleteSupplier as deleteSupplierApi,
  dissociateSupplierProduct,
  getSupplier,
  listSuppliers,
  restoreSupplier as restoreSupplierApi,
  updateSupplier as updateSupplierApi,
  type SupplierLinkedProduct,
} from '../api/supplierApi';
import { FormAlert } from '../components/auth/FormAlert';
import {
  SupplierFormModal,
  type SupplierSubmitResult,
} from '../components/suppliers/SupplierFormModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { PaginationBar } from '../components/ui/PaginationBar';
import { useAuth } from '../context/AuthContext';
import type { PaginationMeta, Product, Supplier } from '../types';
import { formatQty, isWholeNumberUnit } from '../utils/format';

type StatusFilter = 'active' | 'archived' | 'all';

const PAGE_SIZE = 10;

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  limit: PAGE_SIZE,
  totalItems: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};

function formatLocation(supplier: Supplier): string {
  const parts = [supplier.address.city, supplier.address.state].filter(Boolean);
  return parts.join(', ');
}

function formatFullAddress(supplier: Supplier): string {
  const base = [supplier.address.line, supplier.address.city, supplier.address.state]
    .filter(Boolean)
    .join(', ');
  if (base && supplier.address.pincode) return `${base} - ${supplier.address.pincode}`;
  if (supplier.address.pincode) return `PIN ${supplier.address.pincode}`;
  return base;
}

export function SuppliersPage() {
  const { user, shopId } = useAuth();
  const isOwner = user?.role === 'owner';

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<Supplier | null>(null);
  const [linkedProducts, setLinkedProducts] = useState<SupplierLinkedProduct[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [linkingOpen, setLinkingOpen] = useState(false);
  const [shopProducts, setShopProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [linkingBusy, setLinkingBusy] = useState(false);

  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadShopProducts = useCallback(async () => {
    if (!shopId) return;
    try {
      const res = await listProducts({ status: 'active', limit: 100, sort: 'name' });
      setShopProducts(res.products);
    } catch {
      // Non-blocking: drawer still fetches linked products via GET /suppliers/:id
    }
  }, [shopId]);

  const loadSuppliers = useCallback(async () => {
    if (!shopId) return;
    setLoadingList(true);
    setListError('');
    try {
      const res = await listSuppliers({
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        status: statusFilter,
        sort: 'name',
      });
      setSuppliers(res.suppliers);
      setPagination(res.pagination);
    } catch (error) {
      setListError(extractApiError(error, 'Could not load suppliers.').message);
      setSuppliers([]);
      setPagination(EMPTY_PAGINATION);
    } finally {
      setLoadingList(false);
    }
  }, [shopId, page, debouncedSearch, statusFilter]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  useEffect(() => {
    loadShopProducts();
  }, [loadShopProducts]);

  const productsBySupplier = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const product of shopProducts) {
      if (!product.supplierId) continue;
      const list = map.get(product.supplierId);
      if (list) list.push(product);
      else map.set(product.supplierId, [product]);
    }
    return map;
  }, [shopProducts]);

  useEffect(() => {
    setSelected(null);
    setLinkedProducts([]);
    setLinkingOpen(false);
    setFeedback(null);
  }, [shopId]);

  const loadSupplierDetail = useCallback(async (supplier: Supplier) => {
    setSelected(supplier);
    setLinkedProducts([]);
    setDetailError('');
    setLinkingOpen(false);
    setSelectedProductId('');
    setLoadingDetail(true);
    try {
      const detail = await getSupplier(supplier.id);
      setSelected(detail.supplier);
      setLinkedProducts(detail.products);
    } catch (error) {
      setDetailError(
        extractApiError(error, 'Could not load supplier details.').message
      );
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const openLinkPicker = async () => {
    if (linkingOpen) {
      setLinkingOpen(false);
      return;
    }
    setLinkingOpen(true);
    setDetailError('');
    setSelectedProductId('');
    setLoadingProducts(true);
    try {
      const res = await listProducts({ status: 'active', limit: 100, sort: 'name' });
      setShopProducts(res.products);
    } catch (error) {
      setDetailError(
        extractApiError(error, 'Could not load products to link.').message
      );
      setLinkingOpen(false);
    } finally {
      setLoadingProducts(false);
    }
  };

  const linkableProducts = useMemo(() => {
    const linkedIds = new Set(linkedProducts.map((p) => p.id));
    return shopProducts.filter((p) => !linkedIds.has(p.id));
  }, [shopProducts, linkedProducts]);

  const handleLinkProduct = async () => {
    if (!selected || !selectedProductId) return;
    setLinkingBusy(true);
    setDetailError('');
    try {
      const res = await associateSupplierProducts(selected.id, [selectedProductId]);
      setSelected(res.supplier);
      setLinkedProducts(res.products);
      setSelectedProductId('');
      setLinkingOpen(false);
      setFeedback({
        variant: 'success',
        message: `Linked product to "${selected.name}".`,
      });
      await loadShopProducts();
    } catch (error) {
      setDetailError(extractApiError(error, 'Could not link product.').message);
    } finally {
      setLinkingBusy(false);
    }
  };

  const handleUnlinkProduct = async (supplierId: string, product: SupplierLinkedProduct) => {
    setDetailError('');
    setLinkingBusy(true);
    try {
      await dissociateSupplierProduct(supplierId, product.id);
      setLinkedProducts((prev) => prev.filter((p) => p.id !== product.id));
      setFeedback({
        variant: 'success',
        message: `Removed "${product.name}" from supplier.`,
      });
      await loadShopProducts();
    } catch (error) {
      setDetailError(extractApiError(error, 'Could not unlink product.').message);
    } finally {
      setLinkingBusy(false);
    }
  };

  const openAddModal = () => {
    setFeedback(null);
    setModalMode('add');
    setEditTarget(null);
    setModalOpen(true);
  };

  const openEditModal = (supplier: Supplier) => {
    setFeedback(null);
    setModalMode('edit');
    setEditTarget(supplier);
    setModalOpen(true);
  };

  const handleFormSubmit = async (payload: {
    name: string;
    phone: string;
    email: string;
    line: string;
    city: string;
    state: string;
    pincode: string;
    leadTimeDays?: number;
    notes: string;
  }): Promise<SupplierSubmitResult> => {
    try {
      if (modalMode === 'edit' && editTarget) {
        const updated = await updateSupplierApi(editTarget.id, {
          name: payload.name,
          phone: payload.phone || null,
          email: payload.email || null,
          address: {
            line: payload.line || null,
            city: payload.city || null,
            state: payload.state || null,
            pincode: payload.pincode || null,
          },
          leadTimeDays: payload.leadTimeDays,
          notes: payload.notes || null,
        });
        setFeedback({
          variant: 'success',
          message: `Updated supplier "${updated.name}".`,
        });
        await loadSuppliers();
        if (selected?.id === updated.id) {
          await loadSupplierDetail(updated);
        }
        return { ok: true };
      }

      const addressHasValue = Boolean(
        payload.line || payload.city || payload.state || payload.pincode
      );
      const created = await createSupplier({
        name: payload.name,
        phone: payload.phone || undefined,
        email: payload.email || undefined,
        address: addressHasValue
          ? {
              line: payload.line || undefined,
              city: payload.city || undefined,
              state: payload.state || undefined,
              pincode: payload.pincode || undefined,
            }
          : undefined,
        leadTimeDays: payload.leadTimeDays,
        notes: payload.notes || undefined,
      });
      setPage(1);
      setFeedback({
        variant: 'success',
        message: `Added supplier "${created.supplier.name}".`,
      });
      await loadSuppliers();
      return { ok: true };
    } catch (error) {
      const apiErr = extractApiError(error, 'Could not save supplier.');
      return {
        ok: false,
        error: apiErr.message,
        fieldErrors: apiErr.fieldErrors,
      };
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      const res = await deleteSupplierApi(target.id);
      setDeleteTarget(null);
      if (selected?.id === target.id) {
        setSelected(null);
        setLinkedProducts([]);
      }
      setFeedback({ variant: 'success', message: res.message });
      await Promise.all([loadSuppliers(), loadShopProducts()]);
    } catch (error) {
      setDeleteTarget(null);
      setFeedback({
        variant: 'error',
        message: extractApiError(error, 'Could not remove supplier.').message,
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleRestore = async (supplier: Supplier) => {
    setFeedback(null);
    try {
      const restored = await restoreSupplierApi(supplier.id);
      setFeedback({
        variant: 'success',
        message: `Restored supplier "${restored.name}".`,
      });
      await loadSuppliers();
      if (selected?.id === restored.id) {
        await loadSupplierDetail(restored);
      }
    } catch (error) {
      setFeedback({
        variant: 'error',
        message: extractApiError(error, 'Could not restore supplier.').message,
      });
    }
  };

  const hasActiveFilters = searchInput.trim() !== '' || statusFilter !== 'active';

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('active');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            Suppliers
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage distributor contact details, delivery lead times, and linked products.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F766E] px-4 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
        >
          <Plus className="h-4 w-4" />
          Add Supplier
        </button>
      </div>

      {feedback && (
        <div className="relative">
          <FormAlert variant={feedback.variant} message={feedback.message} />
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="absolute top-2.5 right-2.5 rounded-md p-1 text-current opacity-60 transition-opacity hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, phone, email, or city"
              aria-label="Search suppliers"
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['active', 'Active'],
                  ['archived', 'Archived'],
                  ['all', 'All'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(key);
                    setPage(1);
                  }}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    statusFilter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-teal-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {loadingList ? (
          <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500">
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-[#0F766E]"
            />
            Loading suppliers…
          </div>
        ) : listError ? (
          <div className="p-6">
            <FormAlert
              variant="error"
              message={listError}
              action={
                <button
                  type="button"
                  onClick={loadSuppliers}
                  className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
                >
                  Retry
                </button>
              }
            />
          </div>
        ) : suppliers.length === 0 ? (
          <EmptyState
            title="No suppliers found"
            description={
              hasActiveFilters
                ? 'Try adjusting your search or status filter.'
                : 'Add your first distributor to link products and track purchases.'
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openAddModal}
                  className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
                >
                  Add Supplier
                </button>
              )
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-5 py-3">Supplier</th>
                    <th className="px-4 py-3">Contact info</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Supplies</th>
                    <th className="px-4 py-3 text-right">Lead time</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suppliers.map((supplier) => {
                    const location = formatLocation(supplier);
                    const supplied = productsBySupplier.get(supplier.id) ?? [];
                    const suppliedPreview = supplied
                      .slice(0, 2)
                      .map((p) => p.name)
                      .join(', ');
                    const suppliedExtra = supplied.length - 2;
                    return (
                      <tr
                        key={supplier.id}
                        className="transition-colors hover:bg-slate-50/70"
                      >
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            onClick={() => loadSupplierDetail(supplier)}
                            className="text-left font-medium text-slate-900 hover:text-[#0F766E]"
                          >
                            {supplier.name}
                          </button>
                          {supplier.notes && (
                            <p className="mt-0.5 max-w-[260px] truncate text-xs text-slate-500">
                              {supplier.notes}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {supplier.phone ? (
                            <p className="flex items-center gap-1.5 font-mono text-[13px] text-slate-700 tabular-nums">
                              <Phone
                                className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                aria-hidden="true"
                              />
                              {supplier.phone}
                            </p>
                          ) : (
                            <p className="text-xs text-slate-400">No phone</p>
                          )}
                          {supplier.email ? (
                            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                              <Mail
                                className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                aria-hidden="true"
                              />
                              {supplier.email}
                            </p>
                          ) : (
                            <p className="mt-0.5 text-xs text-slate-400">No email</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          {location ? (
                            <p>{location}</p>
                          ) : (
                            <p className="text-xs text-slate-400">—</p>
                          )}
                          {supplier.address.pincode && (
                            <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                              PIN {supplier.address.pincode}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {supplied.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => loadSupplierDetail(supplier)}
                              className="text-left text-xs font-medium text-slate-700 hover:text-[#0F766E]"
                            >
                              {suppliedPreview}
                              {suppliedExtra > 0 ? ` +${suppliedExtra} more` : ''}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right text-slate-700 whitespace-nowrap tabular-nums">
                          {supplier.leadTimeDays}{' '}
                          {supplier.leadTimeDays === 1 ? 'day' : 'days'}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                              supplier.isActive
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {supplier.isActive ? 'Active' : 'Archived'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(supplier)}
                              aria-label={`Edit ${supplier.name}`}
                              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            {supplier.isActive ? (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(supplier)}
                                disabled={!isOwner}
                                aria-label={`Delete or archive ${supplier.name}`}
                                title={
                                  isOwner
                                    ? 'Delete or archive supplier'
                                    : 'Owner only'
                                }
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRestore(supplier)}
                                disabled={!isOwner}
                                aria-label={`Restore ${supplier.name}`}
                                title={isOwner ? 'Restore supplier' : 'Owner only'}
                                className="rounded-lg p-2 text-[#0F766E] transition-colors hover:bg-[#F0FDFA] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <RotateCcw className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationBar pagination={pagination} onPageChange={setPage} />
          </>
        )}
      </section>

      <Drawer
        open={Boolean(selected)}
        onClose={() => {
          setSelected(null);
          setLinkedProducts([]);
          setLinkingOpen(false);
        }}
        title={selected?.name ?? ''}
        subtitle={
          selected
            ? [
                formatLocation(selected) || null,
                selected.isActive ? 'Active' : 'Archived',
              ]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        footer={
          selected ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => openEditModal(selected)}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit details
              </button>
              {selected.isActive ? (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selected)}
                  disabled={!isOwner}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleRestore(selected)}
                  disabled={!isOwner}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-3 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {selected && (
          <div className="space-y-6 text-sm">
            {detailError && <FormAlert variant="error" message={detailError} />}

            <div className="space-y-3 border-b border-slate-200 pb-5">
              {selected.phone && (
                <p className="flex items-center gap-2 text-slate-700">
                  <Phone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{selected.phone}</span>
                </p>
              )}
              {selected.email && (
                <p className="flex items-center gap-2 text-slate-700">
                  <Mail className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <span>{selected.email}</span>
                </p>
              )}
              {formatFullAddress(selected) && (
                <p className="flex items-start gap-2 text-slate-700">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                  <span>{formatFullAddress(selected)}</span>
                </p>
              )}
              <p className="text-slate-700">
                <span className="text-slate-500">Typical lead time:</span>{' '}
                <span className="font-medium tabular-nums">
                  {selected.leadTimeDays}{' '}
                  {selected.leadTimeDays === 1 ? 'day' : 'days'}
                </span>
              </p>
              {selected.notes && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  {selected.notes}
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900">
                  Linked products ({linkedProducts.length})
                </h3>
                {selected.isActive && (
                  <button
                    type="button"
                    onClick={openLinkPicker}
                    disabled={linkingBusy}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F766E] transition-colors hover:bg-teal-50 disabled:opacity-50"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Link product
                  </button>
                )}
              </div>

              {linkingOpen && selected.isActive && (
                <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  {loadingProducts ? (
                    <p className="text-xs text-slate-500">Loading products…</p>
                  ) : linkableProducts.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      All active products in your shop are already linked to this supplier.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <select
                        value={selectedProductId}
                        onChange={(e) => setSelectedProductId(e.target.value)}
                        aria-label="Choose product to link"
                        className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-[#0F766E] focus:outline-none"
                      >
                        <option value="">Select a product…</option>
                        {linkableProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.unit})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleLinkProduct}
                        disabled={!selectedProductId || linkingBusy}
                        className="h-9 shrink-0 rounded-lg bg-[#0F766E] px-3.5 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-50"
                      >
                        {linkingBusy ? 'Linking…' : 'Link'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-200">
                {loadingDetail ? (
                  <p className="py-4 text-slate-500">Loading linked products…</p>
                ) : linkedProducts.length === 0 ? (
                  <p className="py-4 text-slate-500">
                    No active products linked to this supplier.
                  </p>
                ) : (
                  linkedProducts.map((prod) => (
                    <div
                      key={prod.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">
                          {prod.name}
                        </p>
                        <p className="font-mono text-xs text-slate-500 tabular-nums">
                          {prod.sku || 'No SKU'} ·{' '}
                          {formatQty(prod.stockQuantity, prod.unit, !isWholeNumberUnit(prod.unit))}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={linkingBusy}
                        onClick={() => handleUnlinkProduct(selected.id, prod)}
                        className="shrink-0 text-xs font-medium text-slate-500 hover:text-red-700 disabled:opacity-50"
                      >
                        Unlink
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <SupplierFormModal
        open={modalOpen}
        mode={modalMode}
        initialSupplier={editTarget}
        onClose={() => setModalOpen(false)}
        onSubmit={handleFormSubmit}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete or archive supplier?"
        description={
          deleteTarget
            ? `If "${deleteTarget.name}" has no purchase records, it will be permanently deleted. If it has purchase history, it will be archived safely and unlinked from active products.`
            : ''
        }
        confirmLabel={deleting ? 'Processing…' : 'Confirm'}
        variant="danger"
        onConfirm={handleConfirmDelete}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
