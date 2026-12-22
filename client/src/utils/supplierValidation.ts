import { isValidPincode } from './format';

export interface SupplierFormValues {
  name: string;
  phone: string;
  email: string;
  line: string;
  city: string;
  state: string;
  pincode: string;
  leadTimeDays: string;
  notes?: string;
}

export type SupplierFieldErrors = Partial<Record<keyof SupplierFormValues, string>>;

const SUPPLIER_PHONE_PATTERN = /^\+?[0-9][0-9\s-]{6,14}$/;

export function validateSupplierForm(values: SupplierFormValues): SupplierFieldErrors {
  const errors: SupplierFieldErrors = {};

  const name = values.name.trim();
  if (!name) {
    errors.name = 'Supplier name is required.';
  } else if (name.length < 2) {
    errors.name = 'Supplier name must be at least 2 characters.';
  } else if (name.length > 100) {
    errors.name = 'Supplier name must be at most 100 characters.';
  }

  const phone = values.phone.trim();
  if (phone && !SUPPLIER_PHONE_PATTERN.test(phone)) {
    errors.phone = 'Enter a valid phone number.';
  }

  const trimmedEmail = values.email.trim();
  if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    errors.email = 'Enter a valid email address.';
  } else if (trimmedEmail.length > 254) {
    errors.email = 'Email is too long.';
  }

  if (values.line.trim().length > 200) {
    errors.line = 'Address is too long.';
  }

  if (values.city.trim().length > 60) {
    errors.city = 'City name is too long.';
  }

  if (values.state.trim().length > 60) {
    errors.state = 'State name is too long.';
  }

  const pincode = values.pincode.trim();
  if (pincode && !isValidPincode(pincode)) {
    errors.pincode = 'Enter a valid 6-digit PIN code.';
  }

  const leadStr = values.leadTimeDays.trim();
  if (leadStr !== '') {
    const lead = Number(leadStr);
    if (!Number.isFinite(lead) || lead < 0 || !Number.isInteger(lead)) {
      errors.leadTimeDays = 'Lead time must be a whole number of days.';
    } else if (lead > 60) {
      errors.leadTimeDays = 'Lead time must be at most 60 days.';
    }
  }

  if ((values.notes ?? '').trim().length > 500) {
    errors.notes = 'Notes must be at most 500 characters.';
  }

  return errors;
}
