import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { extractApiError } from '../api/client';
import {
  getDailySalesSummary,
  getMonthlySalesSummary,
  type DailySalesSummaryResponse,
  type MonthlySalesSummaryResponse,
} from '../api/saleApi';
import { FormAlert } from '../components/auth/FormAlert';
import { SalesBarChart } from '../components/charts/SalesBarChart';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';
import type { DailySalesPoint, PaymentMethod } from '../types';
import { formatDateIST, formatINR, todayInIST } from '../utils/format';
import { buildCsvContent, downloadCsv } from '../utils/inventory';

type ReportView = 'daily' | 'monthly';
type ChartMetric = 'revenue' | 'profit';

const PAYMENT_METHODS: PaymentMethod[] = ['upi', 'cash', 'card'];

function formatShortDayIST(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day, 6, 30));
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(dt);
}

export function ReportsPage() {
  const { shopId } = useAuth();
  const today = todayInIST();

  const [view, setView] = useState<ReportView>('daily');
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [chartMetric, setChartMetric] = useState<ChartMetric>('revenue');

  const [dailyReport, setDailyReport] = useState<DailySalesSummaryResponse | null>(null);
  const [monthlyReport, setMonthlyReport] = useState<MonthlySalesSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exported, setExported] = useState(false);

  const loadReport = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    try {
      if (view === 'daily') {
        const res = await getDailySalesSummary(selectedDate);
        setDailyReport(res);
      } else {
        const res = await getMonthlySalesSummary(selectedMonth);
        setMonthlyReport(res);
      }
    } catch (err) {
      setError(extractApiError(err, 'Could not load sales report.').message);
    } finally {
      setLoading(false);
    }
  }, [shopId, view, selectedDate, selectedMonth]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const activeSummary = view === 'daily' ? dailyReport?.summary : monthlyReport?.summary;

  const totals = {
    revenue: activeSummary?.revenue ?? 0,
    cost: activeSummary?.cost ?? 0,
    profit: activeSummary?.estimatedGrossProfit ?? 0,
    count: activeSummary?.salesCount ?? 0,
    discount: activeSummary?.discount ?? 0,
  };

  const marginPct =
    totals.revenue > 0 ? Math.round((totals.profit / totals.revenue) * 1000) / 10 : 0;
  const avgInvoice = totals.count > 0 ? totals.revenue / totals.count : 0;

  const monthlySeries: DailySalesPoint[] = useMemo(() => {
    const rows = monthlyReport?.dailyBreakdown ?? [];
    return rows.map((row) => ({
      date: row.date,
      label: formatShortDayIST(row.date),
      revenue: row.revenue,
      profit: row.estimatedGrossProfit,
      salesCount: row.salesCount,
    }));
  }, [monthlyReport]);

  const dailyPaymentSplit = useMemo(() => {
    const map = new Map<PaymentMethod, { count: number; revenue: number }>();
    for (const row of dailyReport?.byPaymentMethod ?? []) {
      map.set(row.paymentMethod, { count: row.count, revenue: row.revenue });
    }
    const totalRev = dailyReport?.summary.revenue || 0;
    return PAYMENT_METHODS.map((method) => {
      const entry = map.get(method);
      const amount = entry?.revenue ?? 0;
      const count = entry?.count ?? 0;
      const share = totalRev > 0 ? Math.round((amount / totalRev) * 100) : 0;
      return { method, amount, count, share };
    });
  }, [dailyReport]);

  const canExport =
    view === 'daily' ? Boolean(dailyReport) : monthlySeries.length > 0 || Boolean(monthlyReport);

  const handleExport = () => {
    if (view === 'daily' && dailyReport) {
      const csv = buildCsvContent(
        ['Date (IST)', 'Payment Method', 'Invoices', 'Revenue (INR)'],
        dailyPaymentSplit.map((row) => [
          dailyReport.date,
          row.method.toUpperCase(),
          row.count,
          row.amount,
        ])
      );
      downloadCsv(`stocksaathi-daily-${dailyReport.date}.csv`, csv);
    } else if (view === 'monthly' && monthlyReport) {
      const csv = buildCsvContent(
        ['Date (IST)', 'Sales Count', 'Revenue (INR)', 'Cost (INR)', 'Estimated Profit (INR)'],
        monthlyReport.dailyBreakdown.map((d) => [
          d.date,
          d.salesCount,
          d.revenue,
          d.cost,
          d.estimatedGrossProfit,
        ])
      );
      downloadCsv(`stocksaathi-monthly-${monthlyReport.month}.csv`, csv);
    } else {
      return;
    }
    setExported(true);
    window.setTimeout(() => setExported(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Reports
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live IST daily and monthly revenue, cost, and gross profit summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {(['daily', 'monthly'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setView(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  view === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {view === 'daily' ? (
            <input
              type="date"
              value={selectedDate}
              max={today}
              onChange={(e) => setSelectedDate(e.target.value || today)}
              aria-label="Select report date"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none"
            />
          ) : (
            <input
              type="month"
              value={selectedMonth}
              max={today.slice(0, 7)}
              onChange={(e) => setSelectedMonth(e.target.value || today.slice(0, 7))}
              aria-label="Select report month"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#0F766E] focus:outline-none"
            />
          )}

          <button
            type="button"
            onClick={loadReport}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={loading || !canExport}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            {exported ? 'Exported' : 'Export CSV'}
          </button>
        </div>
      </div>

      {error && (
        <FormAlert
          variant="error"
          message={error}
          action={
            <button
              type="button"
              onClick={loadReport}
              className="text-xs font-semibold text-red-800 underline underline-offset-2 hover:text-red-950"
            >
              Retry
            </button>
          }
        />
      )}

      <section className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-2 lg:grid-cols-4">
        <div className="border-b border-slate-200 p-5 sm:border-r lg:border-b-0">
          <p className="text-xs text-slate-500">
            {view === 'daily' ? 'Daily revenue' : 'Monthly revenue'}
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : formatINR(totals.revenue)}
          </p>
          {totals.discount > 0 && !loading && (
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              After {formatINR(totals.discount)} discount
            </p>
          )}
        </div>
        <div className="border-b border-slate-200 p-5 lg:border-r lg:border-b-0">
          <p className="text-xs text-slate-500">Estimated cost of goods</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : formatINR(totals.cost)}
          </p>
        </div>
        <div className="border-b border-slate-200 p-5 sm:border-r sm:border-b-0">
          <p className="text-xs text-slate-500">Estimated gross profit</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : formatINR(totals.profit)}
          </p>
          {!loading && totals.count > 0 && (
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {marginPct.toFixed(1)}% gross margin
            </p>
          )}
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Invoices counted</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : totals.count}
          </p>
          {!loading && totals.count > 0 && (
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Avg {formatINR(avgInvoice)}
            </p>
          )}
        </div>
      </section>

      {loading ? (
        <div className="flex items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-[#0F766E]"
          />
          Loading {view} report…
        </div>
      ) : view === 'daily' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
            <h2 className="text-base font-semibold text-slate-900">
              Payment split
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Completed sales on {formatDateIST(selectedDate)} (IST)
            </p>
            {totals.count === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="No completed sales on this date"
                  description="Pick another IST date or record a sale to see the payment split."
                />
              </div>
            ) : (
              <div className="mt-6 space-y-5">
                {dailyPaymentSplit.map((item) => (
                  <div key={item.method}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium uppercase text-slate-700">
                        {item.method}{' '}
                        <span className="text-xs font-normal normal-case text-slate-500">
                          ({item.count} {item.count === 1 ? 'sale' : 'sales'})
                        </span>
                      </span>
                      <span className="font-mono text-slate-900 tabular-nums">
                        {formatINR(item.amount)}{' '}
                        <span className="text-xs text-slate-500">({item.share}%)</span>
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#0F766E] transition-all duration-200"
                        style={{ width: `${item.share}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
            <h2 className="text-base font-semibold text-slate-900">
              Day breakdown
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Subtotal, discounts, cost, and gross profit for {formatDateIST(selectedDate)}
            </p>
            <dl className="mt-6 divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-600">Subtotal (before discount)</dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums">
                  {formatINR(dailyReport?.summary.subtotal ?? 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-600">Discounts given</dt>
                <dd className="font-mono text-slate-700 tabular-nums">
                  -{formatINR(totals.discount)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-600">Net revenue</dt>
                <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatINR(totals.revenue)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-600">Cost of goods sold (FEFO)</dt>
                <dd className="font-mono text-slate-700 tabular-nums">
                  {formatINR(totals.cost)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="font-medium text-slate-900">Estimated gross profit</dt>
                <dd className="font-mono font-semibold text-[#0F766E] tabular-nums">
                  {formatINR(totals.profit)} ({marginPct.toFixed(1)}%)
                </dd>
              </div>
            </dl>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Daily {chartMetric === 'revenue' ? 'revenue' : 'profit'} breakdown ({selectedMonth})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Actual IST totals for each day with completed sales
                </p>
              </div>
              <div className="inline-flex self-start rounded-lg bg-slate-100 p-1 sm:self-auto">
                {(['revenue', 'profit'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setChartMetric(m)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                      chartMetric === m
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {monthlySeries.length === 0 ? (
              <EmptyState
                title="No sales recorded for this month"
                description="Pick another month or record sales to see the daily IST breakdown."
              />
            ) : (
              <SalesBarChart data={monthlySeries} metric={chartMetric} />
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
            <h2 className="text-base font-semibold text-slate-900">
              Month highlights
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Summary for {selectedMonth} (IST)
            </p>
            <dl className="mt-6 divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-600">Active selling days</dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums">
                  {monthlySeries.length}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-600">Average invoice</dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums">
                  {formatINR(avgInvoice)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-600">Gross margin</dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums">
                  {marginPct.toFixed(1)}%
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-600">Discounts given</dt>
                <dd className="font-mono text-slate-700 tabular-nums">
                  {formatINR(totals.discount)}
                </dd>
              </div>
            </dl>
          </section>

          {monthlyReport && monthlyReport.dailyBreakdown.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-12">
              <div className="border-b border-slate-200 px-6 py-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Daily summary table
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Date (IST)</th>
                      <th className="px-4 py-3 text-right">Invoices</th>
                      <th className="px-4 py-3 text-right">Revenue</th>
                      <th className="px-4 py-3 text-right">Cost</th>
                      <th className="px-6 py-3 text-right">Est. profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyReport.dailyBreakdown.map((day) => (
                      <tr key={day.date} className="hover:bg-slate-50/60">
                        <td className="px-6 py-3 font-medium text-slate-900 tabular-nums">
                          {formatDateIST(day.date)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                          {day.salesCount}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-900 tabular-nums">
                          {formatINR(day.revenue)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                          {formatINR(day.cost)}
                        </td>
                        <td className="px-6 py-3 text-right font-mono font-medium text-[#0F766E] tabular-nums">
                          {formatINR(day.estimatedGrossProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
