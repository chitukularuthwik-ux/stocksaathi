import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

function StockSaathiMark({ light = false }: { light?: boolean }) {
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${light ? 'bg-white/15 text-white ring-1 ring-white/20' : 'bg-[#0F766E] text-white'}`}>
      <svg viewBox="0 0 24 24" fill="none" className="h-[19px] w-[19px]" aria-hidden="true">
        <path d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M12 12L20 7.5M12 12V21M12 12L4 7.5" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

const HIGHLIGHTS = [
  'Batch-level inventory with automatic FEFO / FIFO sales deduction.',
  'Instant IST daily and monthly summaries across cash, UPI, and card.',
  'Multi-shop isolation with dedicated owner and staff access roles.',
];

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#F6F7F9] lg:grid-cols-12">
      <aside className="relative hidden overflow-hidden bg-[#0F2A28] px-12 py-12 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)', backgroundSize: '48px 48px' }}
        />
        <div className="relative z-10">
          <Link to="/" className="inline-flex items-center gap-3 whitespace-nowrap">
            <StockSaathiMark light />
            <span className="font-display text-xl font-bold tracking-tight text-white">StockSaathi</span>
          </Link>
        </div>
        <div className="relative z-10 max-w-md space-y-6">
          <h2 className="font-display text-3xl font-semibold leading-tight tracking-tight text-white">Inventory clarity built for Indian retail stores.</h2>
          <p className="text-[15px] leading-relaxed text-teal-100/80">Track products, expiry batches, suppliers, purchases, and daily sales from one clean workspace.</p>
          <ul className="space-y-3 border-t border-white/15 pt-6 text-sm text-teal-50/90">
            {HIGHLIGHTS.map((item, idx) => (
              <li key={item} className="flex items-start gap-3">
                <span className="mt-0.5 font-mono text-xs text-teal-300/90">0{idx + 1}.</span>
                <span className="leading-snug">{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative z-10 text-xs text-teal-100/60">Built for kirana &amp; grocery businesses across India · INR · IST</p>
      </aside>
      <main className="flex flex-col items-center justify-center px-4 py-10 sm:px-6 lg:col-span-7 lg:px-12">
        <div className="w-full max-w-md">
          <div className="mb-8 flex justify-center lg:hidden">
            <Link to="/" className="inline-flex items-center gap-2.5 whitespace-nowrap">
              <StockSaathiMark />
              <span className="font-display text-xl font-bold tracking-tight text-slate-900">StockSaathi</span>
            </Link>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="mb-6">
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
              <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
            </div>
            {children}
            {footer && <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">{footer}</div>}
          </div>
        </div>
      </main>
    </div>
  );
}
