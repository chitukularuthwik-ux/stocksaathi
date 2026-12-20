import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../components/auth/AuthLayout';
import { FormAlert } from '../components/auth/FormAlert';
import { FormInput } from '../components/auth/FormInput';
import { PasswordInput } from '../components/auth/PasswordInput';
import { SubmitButton } from '../components/auth/SubmitButton';
import { validateLoginForm, type FieldErrors, type LoginValues } from '../utils/authValidation';

export function LoginPage() {
  const [values, setValues] = useState<LoginValues>({ email: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors<LoginValues>>({});
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const handleChange = (field: keyof LoginValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    if (serverError) setServerError('');
    if (successMessage) setSuccessMessage('');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(''); setSuccessMessage('');
    const nextErrors = validateLoginForm(values);
    if (Object.keys(nextErrors).length > 0) { setErrors(nextErrors); return; }
    setErrors({});
    setLoading(true);
    window.setTimeout(() => {
      setLoading(false);
      if (values.email.trim().toLowerCase() === 'error@stocksaathi.in') {
        setServerError('Invalid email or password. Please try again.');
        return;
      }
      setSuccessMessage('Signed in successfully. Backend authentication is not connected yet.');
    }, 800);
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to manage your store inventory, batches, and daily sales."
      footer={<>New to StockSaathi? <Link to="/register" className="font-semibold text-[#0F766E] hover:text-[#115E59] hover:underline">Create an account</Link></>}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && <FormAlert variant="error" message={serverError} />}
        {successMessage && (
          <FormAlert variant="success" message={successMessage} action={<Link to="/" className="inline-block text-xs font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-950">Open dashboard preview</Link>} />
        )}
        <FormInput id="login-email" label="Email" type="email" autoComplete="email" placeholder="owner@balajikirana.in" value={values.email} onChange={(e) => handleChange('email', e.target.value)} error={errors.email} disabled={loading} />
        <PasswordInput id="login-password" label="Password" autoComplete="current-password" placeholder="Enter your password" value={values.password} onChange={(e) => handleChange('password', e.target.value)} error={errors.password} disabled={loading} />
        <div className="pt-2"><SubmitButton loading={loading} loadingText="Signing in…">Login</SubmitButton></div>
        <p className="text-center text-xs text-slate-400">Frontend UI preview — use any valid email, or <span className="font-mono text-slate-500">error@stocksaathi.in</span> to test an error banner.</p>
      </form>
    </AuthLayout>
  );
}
