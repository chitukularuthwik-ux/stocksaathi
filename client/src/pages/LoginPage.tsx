import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/auth/AuthLayout';
import { FormAlert } from '../components/auth/FormAlert';
import { FormInput } from '../components/auth/FormInput';
import { PasswordInput } from '../components/auth/PasswordInput';
import { SubmitButton } from '../components/auth/SubmitButton';
import { useAuth } from '../context/AuthContext';
import {
  validateLoginForm,
  type FieldErrors,
  type LoginValues,
} from '../utils/authValidation';

interface LocationState {
  from?: { pathname?: string };
}

export function LoginPage() {
  const { isAuthenticated, login, sessionNotice, clearSessionNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const rawRedirect = (location.state as LocationState | null)?.from?.pathname;
  const redirectTo =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/';

  const [values, setValues] = useState<LoginValues>({ email: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors<LoginValues>>({});
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState('');

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleChange = (field: keyof LoginValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (serverError) setServerError('');
    if (sessionNotice) clearSessionNotice();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setServerError('');
    if (sessionNotice) clearSessionNotice();

    const nextErrors = validateLoginForm(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setLoading(true);
    const result = await login({
      email: values.email,
      password: values.password,
    });
    setLoading(false);

    if (!result.ok) {
      const apiErr = result.error;
      if (apiErr?.fieldErrors) {
        setErrors({
          email: apiErr.fieldErrors.email,
          password: apiErr.fieldErrors.password,
        });
      }
      setServerError(apiErr?.message || 'Invalid email or password.');
      return;
    }

    navigate(redirectTo, { replace: true });
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to manage your store inventory, batches, and daily sales."
      footer={
        <>
          New to StockSaathi?{' '}
          <Link
            to="/register"
            className="font-semibold text-[#0F766E] transition-colors hover:text-[#115E59] hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {sessionNotice && !serverError && (
          <FormAlert variant="error" message={sessionNotice} />
        )}
        {serverError && <FormAlert variant="error" message={serverError} />}

        <FormInput
          id="login-email"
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
          id="login-password"
          label="Password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={values.password}
          onChange={(e) => handleChange('password', e.target.value)}
          error={errors.password}
          disabled={loading}
        />

        <div className="pt-2">
          <SubmitButton loading={loading} loadingText="Signing in…">
            Login
          </SubmitButton>
        </div>
      </form>
    </AuthLayout>
  );
}
