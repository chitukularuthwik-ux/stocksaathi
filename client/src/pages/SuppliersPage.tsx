import { useMemo, useState } from 'react';
import {
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { FormAlert } from '../components/auth/FormAlert';
import { SupplierFormModal } from '../components/suppliers/SupplierFormModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { useStore } from '../context/StoreContext';
import type { Supplier } from '../types';

type StatusFilter = 'active' | 'archived' | 'all';

export function SuppliersPage() {
  const {
    suppliers,
    products,
    user,
    addSupplier,
    updateSupplier,
    archiveOrDeleteSupplier,
    restoreSupplier,
    unlinkProductFromSupplier,
  } = useStore();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [selected, setSelected] = useState<Supplier | null>(null);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [feedback, setFeedback] = useState<{ variant: 'success' | 'error'; message: string } | null>(null);

  const summary = useMemo(() => {
    const active = suppliers.filter((s) => s.isActive);
    const totalLinked = active.reduce((sum, s) => sum + s.productIds.length, 0);
    const avgLead =
      active.length > 0
        ? Math.round((active.reduce((sum, s) => sum + s.leadTimeDays, 0) / active.length) * 10) / 10
        : 0;
    return {
      total: suppliers.length,
      activeCount: active.length,
      archivedCount: suppliers.length - active.length,
      totalLinked,
      avgLead,
    };
  }, [suppliers]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (statusFilter === 'active' && !s.isActive) return false;
      if (statusFilter === 'archived' && s.isActive) return false;
      if (!query) return true;
      return (
        s.name.toLowerCase().includes(query) ||
        s.phone.toLowerCase().includes(query) ||
        (s.email?.toLowerCase().includes(query) ?? false) ||
        s.address.city.toLowerCase().includes(query) ||
        s.address.pincode.includes(query)
      );
    });
  }, [suppliers, search, statusFilter]);

  const liveSelected = selected
    ? suppliers.find((s) => s.id === selected.id) ?? null
    : null;

  const linkedProducts = useMemo(() => {
    if (!liveSelected) return [];
    return products.filter((p) => liveSelected.productIds.includes(p.id));
  }, [liveSelected, products]);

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

  const handleFormSubmit = (payload: {
    name: string;
    phone: string;
    email?: string;
    line: string;
    city: string;
    state: string;
    pincode: string;
    leadTimeDays: number;
  }) => {
    if (modalMode === 'edit' && editTarget) {
      const res = updateSupplier(editTarget.id, payload);
      if (res.ok) {
        setFeedback({ variant: 'success', message: `Updated supplier "${payload.name}".` });
      }
      return res;
    }
    const res = addSupplier(payload);
    if (res.ok) {
      setFeedback({ variant: 'success', message: `Added supplier "${payload.name}".` });
    }
    return res;
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const res = archiveOrDeleteSupplier(target.id);
    if (!res.ok) {
      setFeedback({ variant: 'error', message: res.error ?? 'Could not remove supplier.' });
      return;
    }
    if (selected?.id === target.id && !target.hasPurchaseHistory) {
      setSelected(null);
    }
    setFeedback({
      variant: 'success',
      message: target.hasPurchaseHistory
        ? `Archived "${target.name}" to preserve existing purchase history.`
        : `Deleted supplier "${target.name}".`,
    });
  };

  const handleRestore = (supplier: Supplier) => {
    const res = restoreSupplier(supplier.id);
    if (!res.ok) {
      setFeedback({ variant: 'error', message: res.error ?? 'Could not restore supplier.' });
      return;
    }
    setFeedback({ variant: 'success', message: `Restored supplier "${supplier.name}".` });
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
        <FormAlert variant={feedback.variant} message={feedback.message} />
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-4">
        <div className="border-r border-b border-slate-200 px-5 py-4 lg:border-b-0">
          <p className="text-xs text-slate-500">Total suppliers</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
            {summary.total}
          </p>
        </div>
        <div className="border-b border-slate-200 px-5 py-4 lg:border-r lg:border-b-0">
          <p className="text-xs text-slate-500">Active distributors</p>
          <p className="mt-1 font-display text-xl font-semibold text-emerald-700 tabular-nums">
            {summary.activeCount}
          </p>
        </div>
        <div className="border-r border-slate-200 px-5 py-4">
          <p className="text-xs text-slate-500">Linked SKUs</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
            {summary.totalLinked}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">Avg. lead time</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
            {summary.avgLead} <span className="font-sans text-sm font-normal text-slate-500">days</span>
          </p>
        </div>
      </div>

      {/* Suppliers Table Card */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email, city, or PIN"
              aria-label="Search suppliers"
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="inline-flex self-start rounded-lg bg-slate-100 p-1 sm:self-auto">
            {(
              [
                ['active', `Active (${summary.activeCount})`],
                ['archived', `Archived (${summary.archivedCount})`],
                ['all', `All (${summary.total})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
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
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No suppliers found"
            description="No distributors match your search or status filter. Switch tabs or add a new supplier."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Supplier</th>
                  <th className="px-4 py-3">Contact info</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3 text-right">Lead time</th>
                  <th className="px-4 py-3 text-right">Products</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((supplier) => (
                  <tr key={supplier.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelected(supplier)}
                        className="text-left font-medium text-slate-900 hover:text-[#0F766E]"
                      >
                        {supplier.name}
                      </button>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {supplier.hasPurchaseHistory ? 'Purchase history linked' : 'No purchases yet'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="flex items-center gap-1.5 font-mono text-[13px] text-slate-700 tabular-nums">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        {supplier.phone}
                      </p>
                      {supplier.email ? (
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                          {supplier.email}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-xs text-slate-400">No email</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      <p>{supplier.address.city}, {supplier.address.state}</p>
                      <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                        PIN {supplier.address.pincode}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-right text-slate-700 whitespace-nowrap tabular-nums">
                      {supplier.leadTimeDays} {supplier.leadTimeDays === 1 ? 'day' : 'days'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-slate-700 tabular-nums">
                      {supplier.productIds.length}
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
                            disabled={user.role !== 'owner'}
                            aria-label={`${supplier.hasPurchaseHistory ? 'Archive' : 'Delete'} ${supplier.name}`}
                            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRestore(supplier)}
                            disabled={user.role !== 'owner'}
                            aria-label={`Restore ${supplier.name}`}
                            className="rounded-lg p-2 text-[#0F766E] transition-colors hover:bg-[#F0FDFA] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Supplier Detail Drawer */}
      <Drawer
        open={Boolean(liveSelected)}
        onClose={() => setSelected(null)}
        title={liveSelected?.name ?? ''}
        subtitle={
          liveSelected
            ? `${liveSelected.address.city}, ${liveSelected.address.state} · ${liveSelected.isActive ? 'Active' : 'Archived'}`
            : undefined
        }
        footer={
          liveSelected ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => openEditModal(liveSelected)}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit details
              </button>
              {liveSelected.isActive ? (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(liveSelected)}
                  disabled={user.role !== 'owner'}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {liveSelected.hasPurchaseHistory ? 'Archive' : 'Delete'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleRestore(liveSelected)}
                  disabled={user.role !== 'owner'}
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
        {liveSelected && (
          <div className="space-y-6 text-sm">
            <div className="space-y-3 border-b border-slate-200 pb-5">
              <p className="flex items-center gap-2 text-slate-700">
                <Phone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="font-mono tabular-nums">{liveSelected.phone}</span>
              </p>
              {liveSelected.email && (
                <p className="flex items-center gap-2 text-slate-700">
                  <Mail className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <span>{liveSelected.email}</span>
                </p>
              )}
              <p className="flex items-start gap-2 text-slate-700">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>
                  {liveSelected.address.line}, {liveSelected.address.city},{' '}
                  {liveSelected.address.state} - {liveSelected.address.pincode}
                </span>
              </p>
              <p className="text-slate-700">
                <span className="text-slate-500">Typical lead time:</span>{' '}
                <span className="font-medium tabular-nums">
                  {liveSelected.leadTimeDays} {liveSelected.leadTimeDays === 1 ? 'day' : 'days'}
                </span>
              </p>
            </div>

            <div>
              <h3 className="font-semibold text-slate-900">
                Linked products ({linkedProducts.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-200">
                {linkedProducts.length === 0 ? (
                  <p className="py-4 text-slate-500">
                    No active products linked to this supplier.
                  </p>
                ) : (
                  linkedProducts.map((prod) => (
                    <div key={prod.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">{prod.name}</p>
                        <p className="font-mono text-xs text-slate-500">{prod.sku}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => unlinkProductFromSupplier(liveSelected.id, prod.id)}
                        className="shrink-0 text-xs font-medium text-slate-500 hover:text-red-700"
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

      {/* Reusable Add / Edit Modal */}
      <SupplierFormModal
        open={modalOpen}
        mode={modalMode}
        initialSupplier={editTarget}
        onClose={() => setModalOpen(false)}
        onSubmit={handleFormSubmit}
      />

      {/* Delete / Archive Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget?.hasPurchaseHistory ? 'Archive supplier?' : 'Delete supplier?'}
        description={
          deleteTarget
            ? deleteTarget.hasPurchaseHistory
              ? `"${deleteTarget.name}" has existing purchase records, so it will be archived (and unlinked from active products) rather than permanently removed. You can restore it anytime.`
              : `Permanently delete "${deleteTarget.name}" from your supplier list? Linked products will be unlinked.`
            : ''
        }
        confirmLabel={deleteTarget?.hasPurchaseHistory ? 'Archive Supplier' : 'Delete Supplier'}
        variant="danger"
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
