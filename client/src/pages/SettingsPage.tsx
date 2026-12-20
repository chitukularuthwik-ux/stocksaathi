import { useState, type FormEvent } from 'react';
import { useStore } from '../context/StoreContext';
import type { UserRole } from '../types';
import { isValidIndianPhone, isValidPincode } from '../utils/format';

export function SettingsPage() {
  const { shop, user, updateShop, setRolePreview } = useStore();
  const [name, setName] = useState(shop.name);
  const [gstin, setGstin] = useState(shop.gstin ?? '');
  const [phone, setPhone] = useState(shop.phone);
  const [email, setEmail] = useState(shop.email);
  const [line, setLine] = useState(shop.address.line);
  const [city, setCity] = useState(shop.address.city);
  const [stateName, setStateName] = useState(shop.address.state);
  const [pincode, setPincode] = useState(shop.address.pincode);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(''); setSaved(false);
    if (!isValidIndianPhone(phone)) { setError('Enter a valid 10-digit Indian phone number.'); return; }
    if (!isValidPincode(pincode)) { setError('Enter a valid 6-digit Indian PIN code.'); return; }
    updateShop({
      ...shop, name: name.trim(), gstin: gstin.trim() || undefined, phone: phone.trim(), email: email.trim(),
      address: { line: line.trim(), city: city.trim(), state: stateName.trim(), pincode: pincode.trim() },
    });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">Configure store profile details and preview owner vs. staff permissions.</p>
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Role permission preview</h2>
            <p className="mt-0.5 text-sm text-slate-500">Test how owner-only actions behave before auth is connected.</p>
          </div>
          <div className="inline-flex shrink-0 self-start rounded-lg bg-slate-100 p-1 sm:self-auto">
            {(['owner', 'staff'] as UserRole[]).map((role) => (
              <button key={role} type="button" onClick={() => setRolePreview(role)} className={`rounded-md px-4 py-1.5 text-xs font-medium capitalize transition-colors ${user.role === role ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>{role}</button>
            ))}
          </div>
        </div>
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="border-b border-slate-200 pb-4">
          <h2 className="text-base font-semibold text-slate-900">Shop profile</h2>
          <p className="mt-0.5 text-sm text-slate-500">Locale locked to INR and Asia/Kolkata (IST). Ready for /api/shops.</p>
        </div>
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
          {saved && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">Shop profile updated locally.</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className="text-xs font-medium text-slate-700">Shop name *</span><input required type="text" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">Phone *</span><input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">GSTIN (optional)</span><input type="text" value={gstin} onChange={(e) => setGstin(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block sm:col-span-2"><span className="text-xs font-medium text-slate-700">Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block sm:col-span-2"><span className="text-xs font-medium text-slate-700">Address line *</span><input required type="text" value={line} onChange={(e) => setLine(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">City *</span><input required type="text" value={city} onChange={(e) => setCity(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">State *</span><input required type="text" value={stateName} onChange={(e) => setStateName(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none" /></label>
            <label className="block"><span className="text-xs font-medium text-slate-700">6-digit PIN code *</span><input required maxLength={6} type="text" value={pincode} onChange={(e) => setPincode(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none" /></label>
          </div>
          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button type="submit" className="h-10 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white hover:bg-[#115E59]">Save Changes</button>
          </div>
        </form>
      </section>
    </div>
  );
}
