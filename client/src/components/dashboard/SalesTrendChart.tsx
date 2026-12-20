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
import type { DailySalesPoint } from '../../types';
import { formatINR } from '../../utils/format';

interface SalesTrendChartProps {
  data: DailySalesPoint[];
  mode: 'both' | 'revenue' | 'profit';
}

function formatAxisINR(value: number): string {
  if (value === 0) return '₹0';
  if (value >= 1000) return `₹${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k`;
  return `₹${value}`;
}

export function SalesTrendChart({ data, mode }: SalesTrendChartProps) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barGap={4}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E3E7EE" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#64748B', fontSize: 12 }}
            dy={6}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tickFormatter={formatAxisINR}
            tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
            width={54}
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
            labelStyle={{ fontWeight: 600, color: '#0F172A', marginBottom: '4px' }}
            formatter={(value: unknown, name: unknown) => [
              formatINR(Number(value ?? 0)),
              name === 'revenue' ? 'Revenue' : 'Est. Gross Profit',
            ]}
          />
          <Legend
            verticalAlign="top"
            align="right"
            iconType="square"
            iconSize={8}
            itemSorter={null}
            wrapperStyle={{ fontSize: '12px', paddingBottom: '12px' }}
            formatter={(value: string) =>
              value === 'revenue' ? 'Revenue (INR)' : 'Est. Gross Profit (INR)'
            }
          />
          {(mode === 'both' || mode === 'revenue') && (
            <Bar dataKey="revenue" name="revenue" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={28} />
          )}
          {(mode === 'both' || mode === 'profit') && (
            <Bar dataKey="profit" name="profit" fill="#334155" radius={[4, 4, 0, 0]} maxBarSize={28} />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
