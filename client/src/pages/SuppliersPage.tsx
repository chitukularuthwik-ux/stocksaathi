import { useMemo, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { useStore } from '../context/StoreContext';
import type { Supplier } from '../types';
import { isValidIndianPhone, isValidPincode } from '../utils/format';

type StatusFilter = 'active' | 'archived' | 'all';

export function SuppliersPage() {
  const { suppliers, products, user, addSupplier, archiveOrDeleteSupplier, restoreSupplier, unlinkProductFromSupplier } = useStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [selected, setSelected] = useState<Supplier | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [actionError, setActionError] = useState('');

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [line, setLine] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Telangana');
  const [pincode, setPincode] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState('2');
  const [formError, setFormError] = useState('');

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
        s.address.city.toLowerCase().includes(query)
      );
    });
  }, [suppliers, search, statusFilter]);

  const liveSelected = selected ? suppliers.find((s) => s.id === selected.id) ?? null : null;
  const linkedProducts = useMemo(() => (liveSelected ? products.filter((p) => liveSelected.productIds.includes(p.id)) : []), [liveSelected, products]);

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!isValidIndianPhone(phone)) { setFormError('Enter a valid 10-digit Indian mobile number.'); return; }
    if (!isValidPincode(pincode)) { setFormError('Enter a valid 6-digit Indian PIN code.'); return; }
    const res = addSupplier({ name, phone, email, line, city, state: stateName, pincode, leadTimeDays: Number(leadTimeDays) || 0 });
    if (!res.ok) { setFormError(res.error ?? 'Could not save supplier.'); return; }
    setName(''); setPhone(''); setEmail(''); setLine(''); setCity(''); setPincode(''); setLeadTimeDays('2'); setAddOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Suppliers</h1>
          <p className="mt-1 text-sm text-slate-500">Manage distributors, delivery lead times, and linked store products.</p>
        </div>
        <button type="button" onClick={() => { setFormError(''); setAddOpen(true); }} className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800">
          <Plus className="h-4 w-4" />
          Add Supplier
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, email, or city" aria-label="Search suppliers" className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:bg-white focus:outline-none" />
          </div>
          <div className="inline-flex self-start rounded-lg bg-slate-100 p-1 sm:self-auto">
            {([['active', 'Active'], ['archived', 'Archived'], ['all', 'All']] as const).map(([key, label]) => (
              <button key={key} type="button" onClick={() => setStatusFilter(key)} className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${statusFilter === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState title="No suppliers found" description="No distributors match the current filter. Switch status or add a new supplier." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Supplier</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3 text-right">Lead time</th>
                  <th className="px-4 py-3 text-right">Products</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((supplier) => (
                  <tr key={supplier.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-5 py-3.5"><button type="button" onClick={() => { setActionError(''); setSelected(supplier); }} className="text-left font-medium text-slate-900 hover:text-[#0F766E]">{supplier.name}</button></td>
                    <td className="px-4 py-3.5"><p className="font-mono text-[13px] text-slate-700 tabular-nums">{supplier.phone}</p>{supplier.email && <p className="text-xs text-slate-500">{supplier.email}</p>}</td>
                    <td className="px-4 py-3.5 text-slate-600">{supplier.address.city}, {supplier.address.pincode}</td>
                    <td className="px-4 py-3.5 text-right text-slate-700 tabular-nums">{supplier.leadTimeDays} {supplier.leadTimeDays === 1 ? 'day' : 'days'}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-slate-700 tabular-nums">{supplier.productIds.length}</td>
                    <td className="px-5 py-3.5"><span className={`text-xs font-medium ${supplier.isActive ? 'text-emerald-700' : 'text-slate-500'}`}>{supplier.isActive ? 'Active' : 'Archived'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Drawer
        open={Boolean(liveSelected)}
        onClose={() => setSelected(null)}
        title={liveSelected?.name ?? ''}
        subtitle={liveSelected ? `${liveSelected.address.city}, ${liveSelected.address.state} · ${liveSelected.isActive ? 'Active' : 'Archived'}` : undefined}
        footer={
          liveSelected ? (
            <div className="space-y-2">
              {actionError && <p role="alert" className="text-xs text-red-700">{actionError}</p>}
              {liveSelected.isActive ? (
                <button
                  type="button"
                  onClick={() => {
                    const res = archiveOrDeleteSupplier(liveSelected.id);
                    if (!res.ok) setActionError(res.error ?? 'Action denied.');
                    else if (!liveSelected.hasPurchaseHistory) setSelected(null);
                  }}
                  disabled={user.role !== 'owner'}
                  className="h-9 w-full rounded-lg border border-red-200 bg-white text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {liveSelected.hasPurchaseHistory ? 'Archive supplier' : 'Delete supplier'}{user.role !== 'owner' ? ' (Owner only)' : ''}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const res = restoreSupplier(liveSelected.id);
                    if (!res.ok) setActionError(res.error ?? 'Action denied.');
                  }}
                  disabled={user.role !== 'owner'}
                  className="h-9 w-full rounded-lg bg-[#0F766E] text-sm font-medium text-white hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Restore supplier{user.role !== 'owner' ? ' (Owner only)' : ''}
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {liveSelected && (
          <div className="space-y-6 text-sm">
            <div className="space-y-2 border-b border-slate-200 pb-5">
              <p className="text-slate-700"><span className="text-slate-500">Phone:</span> <span className="font-mono">{liveSelected.phone}</span></p>
              {liveSelected.email && <p className="text-slate-700"><span className="text-slate-500">Email:</span> {liveSelected.email}</p>}
              <p className="text-slate-700"><span className="text-slate-500">Address:</span> {liveSelected.address.line}, {liveSelected.address.city}, {liveSelected.address.state} - {liveSelected.address.pincode}</p>
              <p className="text-slate-700"><span className="text-slate-500">Lead time:</span> {liveSelected.leadTimeDays} days</p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Linked products ({linkedProducts.length})</h3>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-200">
                {linkedProducts.length === 0 ? (
                  <p className="py-4 text-slate-500">No active products linked to this supplier.</p>
                ) : (
                  linkedProducts.map((prod) => (
                    <div key={prod.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">{prod.name}</p>
                        <p className="font-mono text-xs text-slate-500">{prod.sku}</p>
                      </div>
                      <button type="button" onClick={() => unlinkProductFromSupplier(liveSelected.id, prod.id)} className="shrink-0 text-xs font-medium text-slate-500 hover:text-red-700">Unlink</button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Supplier" description="Add a distributor locally. Ready to connect to POST /api/suppliers.">
        <form onSubmit={handleAdd} className="space-y-4">
          {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{formError}</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className="text-xs font-medium text-slate-700">Supplier name *</span><input required type="text" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Indian phone *</span><input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9848012345" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Email (optional)</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block sm:col-span-2"><span className="text-xs font-medium text-slate-700">Address line *</span><input required type="text" value={line} onChange={(e) => setLine(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">City *</span><input required type="text" value={city} onChange={(e) => setCity(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">State *</span><input required type="text" value={stateName} onChange={(e) => setStateName(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">6-digit PIN code *</span><input required type="text" maxLength={6} value={pincode} onChange={(e) => setPincode(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Lead time (days)</span><input min="0" type="number" value={leadTimeDays} onChange={(e) => setLeadTimeDays(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button type="button" onClick={() => setAddOpen(false)} className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" className="h-10 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white hover:bg-[#115E59]">Save Supplier</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
