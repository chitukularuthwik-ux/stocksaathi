import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../components/auth/AuthLayout';
import { FormAlert } from '../components/auth/FormAlert';
import { FormInput } from '../components/auth/FormInput';
import { PasswordInput } from '../components/auth/PasswordInput';
import { SubmitButton } from '../components/auth/SubmitButton';
import { validateRegisterForm, type FieldErrors, type RegisterValues } from '../utils/authValidation';

const INITIAL_VALUES: RegisterValues = { fullName: '', email: '', password: '', confirmPassword: '' };

export function RegisterPage() {
  const [values, setValues] = useState<RegisterValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<FieldErrors<RegisterValues>>({});
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const handleChange = (field: keyof RegisterValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    if (serverError) setServerError('');
    if (successMessage) setSuccessMessage('');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(''); setSuccessMessage('');
    const nextErrors = validateRegisterForm(values);
    if (Object.keys(nextErrors).length > 0) { setErrors(nextErrors); return; }
    setErrors({});
    setLoading(true);
    window.setTimeout(() => {
      setLoading(false);
      if (values.email.trim().toLowerCase() === 'taken@stocksaathi.in') {
        setServerError('An account with this email already exists.');
        return;
      }
      setSuccessMessage(`Account created for ${values.fullName.trim()}. Backend registration is not connected yet.`);
      setValues(INITIAL_VALUES);
    }, 850);
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Set up your StockSaathi owner profile to start tracking inventory."
      footer={<>Already have an account? <Link to="/login" className="font-semibold text-[#0F766E] hover:text-[#115E59] hover:underline">Sign in</Link></>}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && <FormAlert variant="error" message={serverError} />}
        {successMessage && (
          <FormAlert variant="success" message={successMessage} action={<Link to="/login" className="inline-block text-xs font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-950">Go to login</Link>} />
        )}
        <FormInput id="register-full-name" label="Full name" type="text" autoComplete="name" placeholder="Ramesh Nair" value={values.fullName} onChange={(e) => handleChange('fullName', e.target.value)} error={errors.fullName} disabled={loading} />
        <FormInput id="register-email" label="Email" type="email" autoComplete="email" placeholder="owner@balajikirana.in" value={values.email} onChange={(e) => handleChange('email', e.target.value)} error={errors.email} disabled={loading} />
        <PasswordInput id="register-password" label="Password" autoComplete="new-password" placeholder="At least 8 characters" hint="Use 8 or more characters for a strong password." value={values.password} onChange={(e) => handleChange('password', e.target.value)} error={errors.password} disabled={loading} />
        <PasswordInput id="register-confirm-password" label="Confirm password" autoComplete="new-password" placeholder="Re-enter your password" value={values.confirmPassword} onChange={(e) => handleChange('confirmPassword', e.target.value)} error={errors.confirmPassword} disabled={loading} />
        <div className="pt-2"><SubmitButton loading={loading} loadingText="Creating account…">Create account</SubmitButton></div>
        <p className="text-center text-xs text-slate-400">Frontend UI preview — use <span className="font-mono text-slate-500">taken@stocksaathi.in</span> to test a duplicate email error.</p>
      </form>
    </AuthLayout>
  );
}
