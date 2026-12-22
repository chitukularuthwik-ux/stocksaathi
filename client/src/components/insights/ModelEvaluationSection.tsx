import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ForecastHealthResponse } from '../../api/forecastApi';
import { computeModelComparison } from '../../utils/aiInsights';
import { formatDateIST } from '../../utils/format';
import { SectionCard } from '../dashboard/SectionCard';
import { EmptyState } from '../ui/EmptyState';

interface ModelEvaluationSectionProps {
  health: ForecastHealthResponse | null;
  healthError?: string;
}

export function ModelEvaluationSection({
  health,
  healthError,
}: ModelEvaluationSectionProps) {
  const ml = health?.ml;
  const comparison = computeModelComparison(ml?.metrics);
  const isSynthetic =
    typeof ml?.trainedOn === 'string' && ml.trainedOn.toLowerCase().includes('synthetic');

  const chartData = comparison
    ? [
        {
          metric: 'MAE (units)',
          baseline: comparison.baselineMae,
          randomForest: comparison.rfMae,
        },
        {
          metric: 'RMSE (units)',
          baseline: comparison.baselineRmse,
          randomForest: comparison.rfRmse,
        },
        ...(comparison.baselineWape !== null && comparison.rfWape !== null
          ? [
              {
                metric: 'WAPE (%)',
                baseline: comparison.baselineWape,
                randomForest: comparison.rfWape,
              },
            ]
          : []),
      ]
    : [];

  return (
    <SectionCard
      title="Forecast model evaluation"
      description="Reported error metrics directly from the forecasting service (lower is better)"
    >
      {!health?.mlServiceOnline || !ml ? (
        <EmptyState
          title="Model evaluation unavailable"
          description={
            healthError ||
            'Connect the FastAPI forecasting service to inspect real evaluation metrics and training details.'
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-slate-100 pb-4 text-xs text-slate-600">
            <span className="font-medium text-slate-900">
              {ml.modelLoaded ? 'Model loaded' : 'Model not loaded'}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>{ml.horizonDays}-day horizon</span>
            {ml.featureCount !== null && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="tabular-nums">{ml.featureCount} features</span>
              </>
            )}
            {ml.trainRange && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="tabular-nums">
                  Train {formatDateIST(ml.trainRange[0])} – {formatDateIST(ml.trainRange[1])}
                </span>
              </>
            )}
            {ml.testRange && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="tabular-nums">
                  Test {formatDateIST(ml.testRange[0])} – {formatDateIST(ml.testRange[1])}
                </span>
              </>
            )}
          </div>

          {isSynthetic && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
              <strong className="font-semibold">Synthetic training data notice:</strong>{' '}
              The metrics below were measured on a held-out split of synthetic demonstration sales,
              not your shop&apos;s real orders. Treat ML forecasts as planning guidance until the
              model is retrained on verified store history.
            </div>
          )}

          {!comparison ? (
            <EmptyState
              title="No evaluation metrics returned"
              description="The forecasting service did not include baseline or model error metrics."
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                      barGap={6}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="#E3E7EE"
                      />
                      <XAxis
                        dataKey="metric"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#64748B', fontSize: 12 }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{
                          fill: '#64748B',
                          fontSize: 11,
                          fontFamily: 'IBM Plex Mono, monospace',
                        }}
                        width={44}
                      />
                      <Tooltip
                        cursor={{ fill: '#F1F5F9' }}
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderColor: '#E2E8F0',
                          borderRadius: '10px',
                          boxShadow: '0 8px 24px -6px rgba(15,23,42,0.12)',
                          fontSize: '12px',
                        }}
                        formatter={(value: unknown, name: unknown) => [
                          Number(value ?? 0).toFixed(2),
                          name === 'baseline' ? 'Moving avg (7d)' : 'Random Forest',
                        ]}
                      />
                      <Legend
                        verticalAlign="top"
                        align="right"
                        iconType="square"
                        iconSize={8}
                        wrapperStyle={{ fontSize: '12px', paddingBottom: '10px' }}
                        formatter={(val: string) =>
                          val === 'baseline' ? 'Moving avg baseline' : 'Random Forest'
                        }
                      />
                      <Bar
                        dataKey="baseline"
                        fill="#94A3B8"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={32}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="randomForest"
                        fill="#0F766E"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={32}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-2.5 pr-4">Metric</th>
                        <th className="px-3 py-2.5 text-right">Baseline (7d avg)</th>
                        <th className="px-3 py-2.5 text-right">Random Forest</th>
                        <th className="py-2.5 pl-3 text-right">Change</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-3 pr-4 font-medium text-slate-900">
                          MAE
                          <span className="block text-xs font-normal text-slate-500">
                            Avg absolute error (units)
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                          {comparison.baselineMae.toFixed(2)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                          {comparison.rfMae.toFixed(2)}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-xs font-medium text-emerald-700 tabular-nums">
                          {comparison.maeDelta > 0 ? '+' : ''}
                          {comparison.maeDelta.toFixed(2)}
                          {comparison.maeDeltaPct !== null ? ` (${comparison.maeDeltaPct}%)` : ''}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 pr-4 font-medium text-slate-900">
                          RMSE
                          <span className="block text-xs font-normal text-slate-500">
                            Larger-error penalty (units)
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                          {comparison.baselineRmse.toFixed(2)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                          {comparison.rfRmse.toFixed(2)}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-xs font-medium text-emerald-700 tabular-nums">
                          {comparison.rmseDelta > 0 ? '+' : ''}
                          {comparison.rmseDelta.toFixed(2)}
                          {comparison.rmseDeltaPct !== null ? ` (${comparison.rmseDeltaPct}%)` : ''}
                        </td>
                      </tr>
                      {comparison.baselineWape !== null && comparison.rfWape !== null && (
                        <tr>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            WAPE
                            <span className="block text-xs font-normal text-slate-500">
                              Weighted % error (lower is better)
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                            {comparison.baselineWape.toFixed(1)}%
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                            {comparison.rfWape.toFixed(1)}%
                          </td>
                          <td className="py-3 pl-3 text-right font-mono text-xs font-medium text-slate-600 tabular-nums">
                            {(comparison.rfWape - comparison.baselineWape).toFixed(1)} pts
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <p className="mt-4 text-xs leading-relaxed text-slate-500">
                  {comparison.rfBeatsBaseline
                    ? 'On this held-out test split, Random Forest had lower MAE and RMSE than the 7-day moving-average baseline. Individual slow-moving or newly added products can still have higher error.'
                    : 'Random Forest did not beat the 7-day moving-average baseline on both MAE and RMSE for this test split.'}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
}
