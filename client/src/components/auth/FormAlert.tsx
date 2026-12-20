import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';

interface FormAlertProps {
  variant: 'error' | 'success';
  message: string;
  action?: ReactNode;
}

export function FormAlert({ variant, message, action }: FormAlertProps) {
  const isError = variant === 'error';
  return (
    <div role={isError ? 'alert' : 'status'} className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${isError ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
      {isError ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium leading-snug">{message}</p>
        {action && <div>{action}</div>}
      </div>
    </div>
  );
}
