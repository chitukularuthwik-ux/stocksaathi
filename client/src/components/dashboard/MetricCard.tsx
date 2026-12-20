import type { ReactNode } from 'react';

interface MetricCardProps {
  label: string;
  value: string;
  subtext: string;
  action?: ReactNode;
}

export function MetricCard({ label, value, subtext, action }: MetricCardProps) {
  return (
    <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        {action}
      </div>
      <p className="mt-2.5 font-display text-[26px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums">
        {value}
      </p>
      <p className="mt-2 text-xs text-slate-500 tabular-nums">{subtext}</p>
    </article>
  );
}
