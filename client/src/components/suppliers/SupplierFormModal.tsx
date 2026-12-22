import { useEffect, useState, type FormEvent } from 'react';
import { FormAlert } from '../auth/FormAlert';
import { Modal } from '../ui/Modal';
import type { Supplier } from '../../types';
import {
  validateSupplierForm,
  type SupplierFieldErrors,
  type SupplierFormValues,
} from '../../utils/supplierValidation';

export interface SupplierSubmitResult {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}

interface SupplierFormModalProps {
  open: boolean;
  mode: 'add' | 'edit';
  initialSupplier?: Supplier | null;
  onClose: () => void;
  onSubmit: (values: {
    name: string;
    phone: string;
    email: string;
    line: string;
    city: string;
    state: string;
    pincode: string;
    leadTimeDays?: number;
    notes: string;
  }) => Promise<SupplierSubmitResult> | SupplierSubmitResult;
}

function getInitialValues(supplier?: Supplier | null): SupplierFormValues {
  if (!supplier) {
    return {
      name: '',
      phone: '',
      email: '',
      line: '',
      city: '',
      state: '',
      pincode: '',
      leadTimeDays: '2',
      notes: '',
    };
  }
  return {
    name: supplier.name,
    phone: supplier.phone ?? '',
    email: supplier.email ?? '',
    line: supplier.address?.line ?? '',
    city: supplier.address?.city ?? '',
    state: supplier.address?.state ?? '',
    pincode: supplier.address?.pincode ?? '',
    leadTimeDays: String(supplier.leadTimeDays ?? 2),
    notes: supplier.notes ?? '',
  };
}

export function SupplierFormModal({
  open,
  mode,
  initialSupplier,
  onClose,
  onSubmit,
}: SupplierFormModalProps) {
  const [values, setValues] = useState<SupplierFormValues>(() =>
    getInitialValues(initialSupplier)
  );
  const [fieldErrors, setFieldErrors] = useState<SupplierFieldErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setValues(getInitialValues(mode === 'edit' ? initialSupplier : null));
      setFieldErrors({});
      setFormError('');
      setSubmitting(false);
    }
  }, [open, mode, initialSupplier]);

  const updateField = (key: keyof SupplierFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
    if (formError) setFormError('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');

    const errors = validateSupplierForm(values);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Please fix the highlighted fields before saving.');
      return;
    }

    const leadTrim = values.leadTimeDays.trim();
    setSubmitting(true);
    try {
      const res = await onSubmit({
        name: values.name.trim(),
        phone: values.phone.trim(),
        email: values.email.trim(),
        line: values.line.trim(),
        city: values.city.trim(),
        state: values.state.trim(),
        pincode: values.pincode.trim(),
        leadTimeDays: leadTrim === '' ? undefined : Number(leadTrim),
        notes: (values.notes ?? '').trim(),
      });

      if (!res.ok) {
        if (res.fieldErrors) {
          setFieldErrors((prev) => ({
            ...prev,
            name: res.fieldErrors?.name ?? prev.name,
            phone: res.fieldErrors?.phone ?? prev.phone,
            email: res.fieldErrors?.email ?? prev.email,
            line: res.fieldErrors?.['address.line'] ?? prev.line,
            city: res.fieldErrors?.['address.city'] ?? prev.city,
            state: res.fieldErrors?.['address.state'] ?? prev.state,
            pincode: res.fieldErrors?.['address.pincode'] ?? prev.pincode,
            leadTimeDays: res.fieldErrors?.leadTimeDays ?? prev.leadTimeDays,
            notes: res.fieldErrors?.notes ?? prev.notes,
          }));
        }
        setFormError(res.error ?? 'Could not save supplier.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = (hasError: boolean, mono = false) =>
    `mt-1 h-10 w-full rounded-lg border px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500 ${
      mono ? 'font-mono' : ''
    } ${
      hasError
        ? 'border-red-300 bg-red-50/30 focus:border-red-500'
        : 'border-slate-300 bg-white focus:border-[#0F766E]'
    }`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'edit' ? 'Edit Supplier' : 'Add Supplier'}
      description={
        mode === 'edit'
          ? 'Update distributor contact details, address, delivery lead time, and notes.'
          : 'Add a distributor or wholesaler to your shop.'
      }
      size="lg"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError && <FormAlert variant="error" message={formError} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="sup-name" className="block text-xs font-medium text-slate-700">
              Supplier name *
            </label>
            <input
              id="sup-name"
              type="text"
              value={values.name}
              onChange={(e) => updateField('name', e.target.value)}
              disabled={submitting}
              placeholder="e.g., Lakshmi Wholesale Mart"
              aria-invalid={Boolean(fieldErrors.name)}
              className={inputClass(Boolean(fieldErrors.name))}
            />
            {fieldErrors.name && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.name}</p>
            )}
          </div>

          <div>
            <label htmlFor="sup-phone" className="block text-xs font-medium text-slate-700">
              Phone (optional)
            </label>
            <input
              id="sup-phone"
              type="tel"
              value={values.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              disabled={submitting}
              placeholder="9848012345"
              aria-invalid={Boolean(fieldErrors.phone)}
              className={inputClass(Boolean(fieldErrors.phone), true)}
            />
            {fieldErrors.phone && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.phone}</p>
            )}
          </div>

          <div>
            <label htmlFor="sup-email" className="block text-xs font-medium text-slate-700">
              Email (optional)
            </label>
            <input
              id="sup-email"
              type="email"
              value={values.email}
              onChange={(e) => updateField('email', e.target.value)}
              disabled={submitting}
              placeholder="orders@distributor.in"
              aria-invalid={Boolean(fieldErrors.email)}
              className={inputClass(Boolean(fieldErrors.email))}
            />
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.email}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="sup-line" className="block text-xs font-medium text-slate-700">
              Street address (optional)
            </label>
            <input
              id="sup-line"
              type="text"
              value={values.line}
              onChange={(e) => updateField('line', e.target.value)}
              disabled={submitting}
              placeholder="Street, market, or landmark"
              aria-invalid={Boolean(fieldErrors.line)}
              className={inputClass(Boolean(fieldErrors.line))}
            />
            {fieldErrors.line && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.line}</p>
            )}
          </div>

          <div>
            <label htmlFor="sup-city" className="block text-xs font-medium text-slate-700">
              City (optional)
            </label>
            <input
              id="sup-city"
              type="text"
              value={values.city}
              onChange={(e) => updateField('city', e.target.value)}
              disabled={submitting}
              placeholder="Hyderabad"
              aria-invalid={Boolean(fieldErrors.city)}
              className={inputClass(Boolean(fieldErrors.city))}
            />
            {fieldErrors.city && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.city}</p>
            )}
          </div>

          <div>
            <label htmlFor="sup-state" className="block text-xs font-medium text-slate-700">
              State (optional)
            </label>
            <input
              id="sup-state"
              type="text"
              value={values.state}
              onChange={(e) => updateField('state', e.target.value)}
              disabled={submitting}
              placeholder="Telangana"
              aria-invalid={Boolean(fieldErrors.state)}
              className={inputClass(Boolean(fieldErrors.state))}
            />
            {fieldErrors.state && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.state}</p>
            )}
          </div>

          <div>
            <label htmlFor="sup-pincode" className="block text-xs font-medium text-slate-700">
              6-digit PIN code (optional)
            </label>
            <input
              id="sup-pincode"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={values.pincode}
              onChange={(e) => updateField('pincode', e.target.value)}
              disabled={submitting}
              placeholder="500081"
              aria-invalid={Boolean(fieldErrors.pincode)}
              className={inputClass(Boolean(fieldErrors.pincode), true)}
            />
            {fieldErrors.pincode && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.pincode}</p>
            )}
          </div>

          <div>
            <label htmlFor="sup-lead" className="block text-xs font-medium text-slate-700">
              Lead time (days, 0–60)
            </label>
            <input
              id="sup-lead"
              type="number"
              min="0"
              max="60"
              step="1"
              value={values.leadTimeDays}
              onChange={(e) => updateField('leadTimeDays', e.target.value)}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.leadTimeDays)}
              className={inputClass(Boolean(fieldErrors.leadTimeDays), true)}
            />
            {fieldErrors.leadTimeDays && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.leadTimeDays}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="sup-notes" className="block text-xs font-medium text-slate-700">
              Notes (optional)
            </label>
            <textarea
              id="sup-notes"
              rows={2}
              maxLength={500}
              value={values.notes ?? ''}
              onChange={(e) => updateField('notes', e.target.value)}
              disabled={submitting}
              placeholder="Delivery days, minimum order, credit terms..."
              aria-invalid={Boolean(fieldErrors.notes)}
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500 ${
                fieldErrors.notes
                  ? 'border-red-300 bg-red-50/30 focus:border-red-500'
                  : 'border-slate-300 bg-white focus:border-[#0F766E]'
              }`}
            />
            {fieldErrors.notes && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.notes}</p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
          >
            {submitting && (
              <span
                aria-hidden="true"
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
              />
            )}
            {submitting
              ? 'Saving…'
              : mode === 'edit'
                ? 'Save Changes'
                : 'Save Supplier'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
