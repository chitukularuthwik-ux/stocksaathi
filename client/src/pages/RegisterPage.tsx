import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/auth/AuthLayout';
import { FormAlert } from '../components/auth/FormAlert';
import { FormInput } from '../components/auth/FormInput';
import { PasswordInput } from '../components/auth/PasswordInput';
import { SubmitButton } from '../components/auth/SubmitButton';
import { useAuth } from '../context/AuthContext';
import {
  validateRegisterForm,
  type FieldErrors,
  type RegisterValues,
} from '../utils/authValidation';

const INITIAL_VALUES: RegisterValues = {
  fullName: '',
  shopName: '',
  email: '',
  password: '',
  confirmPassword: '',
};

export function RegisterPage() {
  const { isAuthenticated, register } = useAuth();
  const navigate = useNavigate();

  const [values, setValues] = useState<RegisterValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<FieldErrors<RegisterValues>>({});
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState('');

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleChange = (field: keyof RegisterValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (serverError) setServerError('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setServerError('');

    const nextErrors = validateRegisterForm(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setLoading(true);
    const result = await register({
      name: values.fullName,
      shopName: values.shopName,
      email: values.email,
      password: values.password,
    });
    setLoading(false);

    if (!result.ok) {
      const apiErr = result.error;
      if (apiErr?.fieldErrors) {
        setErrors({
          fullName: apiErr.fieldErrors.name,
          shopName: apiErr.fieldErrors.shopName,
          email: apiErr.fieldErrors.email,
          password: apiErr.fieldErrors.password,
        });
      }
      setServerError(apiErr?.message || 'Could not create your account.');
      return;
    }

    navigate('/', { replace: true });
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Register your shop and owner profile to start tracking inventory."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-[#0F766E] transition-colors hover:text-[#115E59] hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && <FormAlert variant="error" message={serverError} />}

        <FormInput
          id="register-full-name"
          label="Full name"
          type="text"
          autoComplete="name"
          placeholder="Ramesh Nair"
          value={values.fullName}
          onChange={(e) => handleChange('fullName', e.target.value)}
          error={errors.fullName}
          disabled={loading}
        />

        <FormInput
          id="register-shop-name"
          label="Shop name"
          type="text"
          autoComplete="organization"
          placeholder="Sri Balaji Kirana & General"
          value={values.shopName}
          onChange={(e) => handleChange('shopName', e.target.value)}
          error={errors.shopName}
          disabled={loading}
        />

        <FormInput
          id="register-email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="owner@balajikirana.in"
          value={values.email}
          onChange={(e) => handleChange('email', e.target.value)}
          error={errors.email}
          disabled={loading}
        />

        <PasswordInput
          id="register-password"
          label="Password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          hint="Use 8+ characters including at least one letter and one number."
          value={values.password}
          onChange={(e) => handleChange('password', e.target.value)}
          error={errors.password}
          disabled={loading}
        />

        <PasswordInput
          id="register-confirm-password"
          label="Confirm password"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={values.confirmPassword}
          onChange={(e) => handleChange('confirmPassword', e.target.value)}
          error={errors.confirmPassword}
          disabled={loading}
        />

        <div className="pt-2">
          <SubmitButton loading={loading} loadingText="Creating account…">
            Create account
          </SubmitButton>
        </div>
      </form>
    </AuthLayout>
  );
}
