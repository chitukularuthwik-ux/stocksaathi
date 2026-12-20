import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TopSellingProduct } from '../../utils/dashboard';
import { formatINR } from '../../utils/format';

interface TopProductsChartProps {
  data: TopSellingProduct[];
}

interface CategoryTickProps {
  x?: number;
  y?: number;
  payload?: { value: string };
}

function ProductYAxisTick({ x = 0, y = 0, payload }: CategoryTickProps) {
  return (
    <text x={x - 6} y={y} dy={4} textAnchor="end" fill="#334155" fontSize={12}>
      {payload?.value ?? ''}
    </text>
  );
}

export function TopProductsChart({ data }: TopProductsChartProps) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E3E7EE" />
          <XAxis
            type="number"
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => (v === 0 ? '₹0' : `₹${v}`)}
            tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
          />
          <YAxis
            type="category"
            dataKey="shortName"
            axisLine={false}
            tickLine={false}
            width={136}
            tick={<ProductYAxisTick />}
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
            formatter={(value: unknown, _name: unknown, props: { payload?: TopSellingProduct }) => {
              const row = props.payload;
              const qtyLabel = row ? ` (${row.quantitySold} ${row.unit} sold)` : '';
              return [`${formatINR(Number(value ?? 0))}${qtyLabel}`, 'Revenue'];
            }}
            labelFormatter={(_label: unknown, payload: ReadonlyArray<{ payload?: TopSellingProduct }>) =>
              payload?.[0]?.payload?.name ?? ''
            }
          />
          <Bar dataKey="revenue" fill="#0F766E" radius={[0, 4, 4, 0]} barSize={20} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
