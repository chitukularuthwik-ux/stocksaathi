import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { fetchMyShop, updateMyShop } from '../api/authApi';
import { extractApiError } from '../api/client';
import { FormAlert } from '../components/auth/FormAlert';
import { useAuth } from '../context/AuthContext';
import { isValidPincode } from '../utils/format';

export function SettingsPage() {
  const { user, shop, shopId, setShopState } = useAuth();
  const isOwner = user?.role === 'owner';

  const [name, setName] = useState(shop?.name ?? '');
  const [phone, setPhone] = useState(shop?.phone ?? '');
  const [ownerEmail, setOwnerEmail] = useState(shop?.email || user?.email || '');
  const [line, setLine] = useState(shop?.address.line ?? '');
  const [city, setCity] = useState(shop?.address.city ?? '');
  const [stateName, setStateName] = useState(shop?.address.state ?? '');
  const [pincode, setPincode] = useState(shop?.address.pincode ?? '');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  const loadShop = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetchMyShop();
      setShopState(res.shop);
      setName(res.shop.name);
      setPhone(res.shop.phone);
      setOwnerEmail(res.owner?.email || res.shop.email || user?.email || '');
      setLine(res.shop.address.line);
      setCity(res.shop.address.city);
      setStateName(res.shop.address.state);
      setPincode(res.shop.address.pincode);
    } catch (err) {
      setLoadError(extractApiError(err, 'Could not load shop details.').message);
    } finally {
      setLoading(false);
    }
  }, [shopId, setShopState, user?.email]);

  useEffect(() => {
    loadShop();
  }, [loadShop]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isOwner) return;

    setError('');
    setFieldErrors({});
    setSaved(false);

    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const trimmedPincode = pincode.trim();

    if (trimmedName.length < 2) {
      setFieldErrors({ name: 'Shop name must be at least 2 characters.' });
      return;
    }
    if (trimmedPhone && !/^\+?[0-9][0-9\s-]{6,14}$/.test(trimmedPhone)) {
      setFieldErrors({ phone: 'Enter a valid phone number.' });
      return;
    }
    if (trimmedPincode && !isValidPincode(trimmedPincode)) {
      setFieldErrors({ 'address.pincode': 'Enter a valid 6-digit Indian PIN code.' });
      return;
    }

    setSaving(true);
    try {
      const updated = await updateMyShop({
        name: trimmedName,
        phone: trimmedPhone || null,
        address: {
          line: line.trim() || null,
          city: city.trim() || null,
          state: stateName.trim() || null,
          pincode: trimmedPincode || null,
        },
      });
      setShopState(updated.shop);
      setName(updated.shop.name);
      setPhone(updated.shop.phone);
      setLine(updated.shop.address.line);
      setCity(updated.shop.address.city);
      setStateName(updated.shop.address.state);
      setPincode(updated.shop.address.pincode);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      const apiErr = extractApiError(err, 'Could not save shop profile.');
      setError(apiErr.message);
      setFieldErrors(apiErr.fieldErrors ?? {});
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your store profile and review your signed-in account permissions.
        </p>
      </div>

      {/* Account & Role Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Signed-in account
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {user?.name ?? 'User'}
              {ownerEmail ? ` · ${ownerEmail}` : ''}
            </p>
          </div>
          <span className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium capitalize text-slate-700">
            Role: {user?.role ?? 'staff'}
          </span>
        </div>
        {!isOwner && (
          <p className="mt-3 text-xs text-amber-800">
            Only the shop owner can edit store profile settings.
          </p>
        )}
      </section>

      {/* Shop Details Form */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="border-b border-slate-200 pb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Shop profile
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Currency and timezone are set to INR and Asia/Kolkata (IST).
          </p>
        </div>

        {loading ? (
          <div className="flex items-center gap-3 py-10 text-sm text-slate-500">
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-[#0F766E]"
            />
            Loading shop profile…
          </div>
        ) : loadError ? (
          <div className="mt-5">
            <FormAlert
              variant="error"
              message={loadError}
              action={
                <button
                  type="button"
                  onClick={loadShop}
                  className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
                >
                  Retry
                </button>
              }
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && <FormAlert variant="error" message={error} />}
            {saved && <FormAlert variant="success" message="Shop profile saved." />}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Shop name *</span>
                <input
                  required
                  type="text"
                  value={name}
                  disabled={!isOwner || saving}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
                {fieldErrors.name && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors.name}</p>
                )}
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">Phone</span>
                <input
                  type="tel"
                  value={phone}
                  disabled={!isOwner || saving}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
                {fieldErrors.phone && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors.phone}</p>
                )}
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">Owner email (read-only)</span>
                <input
                  type="email"
                  value={ownerEmail}
                  disabled
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Address line</span>
                <input
                  type="text"
                  value={line}
                  disabled={!isOwner || saving}
                  onChange={(e) => setLine(e.target.value)}
                  placeholder="Shop number, street, locality"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
                {fieldErrors['address.line'] && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors['address.line']}</p>
                )}
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">City</span>
                <input
                  type="text"
                  value={city}
                  disabled={!isOwner || saving}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
                {fieldErrors['address.city'] && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors['address.city']}</p>
                )}
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">State</span>
                <input
                  type="text"
                  value={stateName}
                  disabled={!isOwner || saving}
                  onChange={(e) => setStateName(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
                {fieldErrors['address.state'] && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors['address.state']}</p>
                )}
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">6-digit PIN code</span>
                <input
                  maxLength={6}
                  type="text"
                  value={pincode}
                  disabled={!isOwner || saving}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="500001"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-[#0F766E] focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                />
                {fieldErrors['address.pincode'] && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors['address.pincode']}</p>
                )}
              </label>
            </div>

            {isOwner && (
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            )}
          </form>
        )}
      </section>
    </div>
  );
}
