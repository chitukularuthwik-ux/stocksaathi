export interface LoginValues {
  email: string;
  password: string;
}

export interface RegisterValues {
  fullName: string;
  shopName: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | undefined {
  const trimmed = email.trim();
  if (!trimmed) return 'Email address is required.';
  if (trimmed.length > 254) return 'Email must be at most 254 characters.';
  if (!EMAIL_REGEX.test(trimmed)) return 'Enter a valid email address.';
  return undefined;
}

export function validateLoginForm(values: LoginValues): FieldErrors<LoginValues> {
  const errors: FieldErrors<LoginValues> = {};
  const emailError = validateEmail(values.email);
  if (emailError) errors.email = emailError;

  if (!values.password) {
    errors.password = 'Password is required.';
  } else if (values.password.length > 200) {
    errors.password = 'Password is too long.';
  }
  return errors;
}

export function validateRegisterForm(values: RegisterValues): FieldErrors<RegisterValues> {
  const errors: FieldErrors<RegisterValues> = {};
  const trimmedName = values.fullName.trim();
  const trimmedShop = values.shopName.trim();

  if (!trimmedName) {
    errors.fullName = 'Full name is required.';
  } else if (trimmedName.length < 2) {
    errors.fullName = 'Name must be at least 2 characters.';
  } else if (trimmedName.length > 80) {
    errors.fullName = 'Name must be at most 80 characters.';
  }

  if (!trimmedShop) {
    errors.shopName = 'Shop name is required.';
  } else if (trimmedShop.length < 2) {
    errors.shopName = 'Shop name must be at least 2 characters.';
  } else if (trimmedShop.length > 100) {
    errors.shopName = 'Shop name must be at most 100 characters.';
  }

  const emailError = validateEmail(values.email);
  if (emailError) errors.email = emailError;

  if (!values.password) {
    errors.password = 'Password is required.';
  } else if (values.password.length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  } else if (!/[A-Za-z]/.test(values.password)) {
    errors.password = 'Password must contain at least one letter.';
  } else if (!/\d/.test(values.password)) {
    errors.password = 'Password must contain at least one number.';
  } else if (new TextEncoder().encode(values.password).length > 72) {
    errors.password = 'Password is too long (maximum 72 bytes).';
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Please confirm your password.';
  } else if (values.password !== values.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
}
