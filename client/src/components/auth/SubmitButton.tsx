import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface SubmitButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  loadingText?: string;
  children: ReactNode;
}

export function SubmitButton({ loading = false, loadingText = 'Please wait…', disabled, children, className = '', ...props }: SubmitButtonProps) {
  return (
    <button
      type="submit"
      disabled={disabled || loading}
      className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-65 ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      <span>{loading ? loadingText : children}</span>
    </button>
  );
}
