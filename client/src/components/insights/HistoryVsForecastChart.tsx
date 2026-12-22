import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { HistoryForecastPoint } from '../../utils/aiInsights';
import { formatDateIST } from '../../utils/format';

interface HistoryVsForecastChartProps {
  data: HistoryForecastPoint[];
  todayIST: string;
  unitLabel: string;
}

export function HistoryVsForecastChart({
  data,
  todayIST,
  unitLabel,
}: HistoryVsForecastChartProps) {
  const todayPoint = data.find((d) => d.date === todayIST);

  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          margin={{ top: 24, right: 16, left: 0, bottom: 4 }}
        >
          <defs>
            <linearGradient id="actualUnitsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0F766E" stopOpacity={0.14} />
              <stop offset="95%" stopColor="#0F766E" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="#E3E7EE"
          />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#64748B', fontSize: 11 }}
            dy={6}
            minTickGap={16}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
            tick={{
              fill: '#64748B',
              fontSize: 11,
              fontFamily: 'IBM Plex Mono, monospace',
            }}
            width={44}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E2E8F0',
              borderRadius: '10px',
              boxShadow: '0 8px 24px -6px rgba(15,23,42,0.12)',
              fontSize: '12px',
            }}
            labelStyle={{
              fontWeight: 600,
              color: '#0F172A',
              marginBottom: '4px',
            }}
            labelFormatter={(_label, payload) => {
              const point = payload?.[0]?.payload as HistoryForecastPoint | undefined;
              if (!point) return String(_label ?? '');
              const tag = point.kind === 'forecast' ? 'Predicted day' : 'Actual day';
              return `${formatDateIST(point.date)} · ${tag}`;
            }}
            formatter={(value: unknown, name: unknown) => {
              if (value === null || value === undefined) return ['—', ''];
              const numeric = Math.round(Number(value) * 100) / 100;
              if (name === 'actualUnits') {
                return [`${numeric} ${unitLabel}`, 'Actual sold'];
              }
              return [`${numeric} ${unitLabel}`, 'Predicted daily avg'];
            }}
          />
          <Legend
            verticalAlign="top"
            align="right"
            iconSize={10}
            wrapperStyle={{ fontSize: '12px', paddingBottom: '18px' }}
            formatter={(value: string) =>
              value === 'actualUnits'
                ? 'Actual sales (solid)'
                : 'Predicted 7-day avg (dashed)'
            }
          />
          {todayPoint && (
            <ReferenceLine
              x={todayPoint.label}
              stroke="#94A3B8"
              strokeDasharray="4 4"
              label={{
                value: 'Today',
                position: 'insideTopRight',
                fill: '#475569',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          <Area
            type="monotone"
            dataKey="actualUnits"
            stroke="#0F766E"
            strokeWidth={2.25}
            fill="url(#actualUnitsFill)"
            connectNulls={false}
            isAnimationActive={false}
            dot={{ r: 2.5, fill: '#0F766E', strokeWidth: 0 }}
            activeDot={{ r: 4.5, fill: '#0F766E', stroke: '#FFFFFF', strokeWidth: 2 }}
          />
          <Line
            type="monotone"
            dataKey="predictedUnits"
            stroke="#B45309"
            strokeWidth={2.25}
            strokeDasharray="5 4"
            connectNulls={false}
            isAnimationActive={false}
            dot={{ r: 3, fill: '#B45309', strokeWidth: 0 }}
            activeDot={{ r: 4.5, fill: '#B45309', stroke: '#FFFFFF', strokeWidth: 2 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
