import { isValidIndianPhone, isValidPincode } from './format';

export interface SupplierFormValues {
  name: string;
  phone: string;
  email: string;
  line: string;
  city: string;
  state: string;
  pincode: string;
  leadTimeDays: string;
}

export type SupplierFieldErrors = Partial<Record<keyof SupplierFormValues, string>>;

export function validateSupplierForm(values: SupplierFormValues): SupplierFieldErrors {
  const errors: SupplierFieldErrors = {};

  if (!values.name.trim()) {
    errors.name = 'Supplier name is required.';
  } else if (values.name.trim().length < 2) {
    errors.name = 'Supplier name must be at least 2 characters.';
  }

  if (!values.phone.trim()) {
    errors.phone = 'Mobile number is required.';
  } else if (!isValidIndianPhone(values.phone)) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number.';
  }

  const trimmedEmail = values.email.trim();
  if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!values.line.trim()) {
    errors.line = 'Street address is required.';
  }

  if (!values.city.trim()) {
    errors.city = 'City is required.';
  }

  if (!values.state.trim()) {
    errors.state = 'State is required.';
  }

  if (!values.pincode.trim()) {
    errors.pincode = 'PIN code is required.';
  } else if (!isValidPincode(values.pincode)) {
    errors.pincode = 'Enter a valid 6-digit Indian PIN code.';
  }

  const lead = Number(values.leadTimeDays);
  if (values.leadTimeDays.trim() === '' || !Number.isFinite(lead) || lead < 0 || !Number.isInteger(lead)) {
    errors.leadTimeDays = 'Enter a whole number of days (0 or more).';
  } else if (lead > 180) {
    errors.leadTimeDays = 'Lead time cannot exceed 180 days.';
  }

  return errors;
}
