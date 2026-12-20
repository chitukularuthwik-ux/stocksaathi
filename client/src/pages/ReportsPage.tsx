import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { SalesBarChart } from '../components/charts/SalesBarChart';
import { useStore } from '../context/StoreContext';
import { WEEKLY_SALES_SERIES } from '../data/seed';
import { formatINR } from '../utils/format';
import { buildCsvContent, downloadCsv } from '../utils/inventory';

export function ReportsPage() {
  const { sales } = useStore();
  const [view, setView] = useState<'daily' | 'monthly'>('daily');
  const [exported, setExported] = useState(false);

  const totals = useMemo(() => {
    const rev = WEEKLY_SALES_SERIES.reduce((sum, d) => sum + d.revenue, 0);
    const profit = WEEKLY_SALES_SERIES.reduce((sum, d) => sum + d.profit, 0);
    const count = WEEKLY_SALES_SERIES.reduce((sum, d) => sum + d.salesCount, 0);
    const factor = view === 'monthly' ? 4.1 : 1;
    return { revenue: Math.round(rev * factor), profit: Math.round(profit * factor), count: Math.round(count * factor), cost: Math.round((rev - profit) * factor) };
  }, [view]);

  const paymentSplit = useMemo(() => {
    const completed = sales.filter((s) => s.status === 'completed');
    const total = completed.reduce((sum, s) => sum + s.totalAmount, 0) || 1;
    return (['upi', 'cash', 'card'] as const).map((method) => {
      const amount = completed.filter((s) => s.paymentMethod === method).reduce((sum, s) => sum + s.totalAmount, 0);
      return { method, amount, share: Math.round((amount / total) * 100) };
    });
  }, [sales]);

  const handleExport = () => {
    const csv = buildCsvContent(['Date (IST)', 'Sales Count', 'Revenue (INR)', 'Estimated Profit (INR)'], WEEKLY_SALES_SERIES.map((d) => [d.date, d.salesCount, d.revenue, d.profit]));
    downloadCsv(`stocksaathi-${view}-report.csv`, csv);
    setExported(true);
    window.setTimeout(() => setExported(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports</h1>
          <p className="mt-1 text-sm text-slate-500">IST daily and monthly summaries aligned with your sales summary endpoints.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {(['daily', 'monthly'] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setView(tab)} className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${view === tab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>{tab}</button>
            ))}
          </div>
          <button type="button" onClick={handleExport} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="h-3.5 w-3.5" />
            {exported ? 'Exported' : 'Export CSV'}
          </button>
        </div>
      </div>

      <section className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-2 lg:grid-cols-4">
        <div className="border-b border-slate-200 p-5 sm:border-r lg:border-b-0"><p className="text-xs text-slate-500">{view === 'daily' ? '7-day revenue' : 'Projected month revenue'}</p><p className="mt-1.5 font-display text-2xl font-semibold text-slate-900 tabular-nums">{formatINR(totals.revenue)}</p></div>
        <div className="border-b border-slate-200 p-5 lg:border-r lg:border-b-0"><p className="text-xs text-slate-500">Estimated cost of goods</p><p className="mt-1.5 font-display text-2xl font-semibold text-slate-900 tabular-nums">{formatINR(totals.cost)}</p></div>
        <div className="border-b border-slate-200 p-5 sm:border-r sm:border-b-0"><p className="text-xs text-slate-500">Estimated gross profit</p><p className="mt-1.5 font-display text-2xl font-semibold text-slate-900 tabular-nums">{formatINR(totals.profit)}</p></div>
        <div className="p-5"><p className="text-xs text-slate-500">Invoices counted</p><p className="mt-1.5 font-display text-2xl font-semibold text-slate-900 tabular-nums">{totals.count}</p></div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <h2 className="text-base font-semibold text-slate-900">Estimated profit breakdown (IST)</h2>
          <p className="mt-0.5 mb-5 text-xs text-slate-500">Sample breakdown prior to connecting GET /api/sales/summary/{view}</p>
          <SalesBarChart data={WEEKLY_SALES_SERIES} metric="profit" />
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <h2 className="text-base font-semibold text-slate-900">Payment split</h2>
          <p className="mt-0.5 text-xs text-slate-500">Share across completed sales in current session</p>
          <div className="mt-6 space-y-5">
            {paymentSplit.map((item) => (
              <div key={item.method}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium uppercase text-slate-700">{item.method}</span>
                  <span className="font-mono text-slate-900 tabular-nums">{formatINR(item.amount)} <span className="text-xs text-slate-500">({item.share}%)</span></span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-[#0F766E] transition-all duration-200" style={{ width: `${item.share}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
