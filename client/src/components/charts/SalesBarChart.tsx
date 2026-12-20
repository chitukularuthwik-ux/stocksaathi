import { useState } from 'react';
import type { DailySalesPoint } from '../../types';
import { formatINR } from '../../utils/format';

interface SalesBarChartProps {
  data: DailySalesPoint[];
  metric: 'revenue' | 'profit';
}

export function SalesBarChart({ data, metric }: SalesBarChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const rawMax = Math.max(...data.map((d) => d[metric]), 1);
  const step = rawMax >= 10000 ? 5000 : 1000;
  const maxVal = Math.ceil(rawMax / step) * step;
  const chartHeight = 168;
  const barWidth = 28;
  const gap = 32;
  const leftPad = 56;
  const topPad = 14;
  const bottomPad = 30;
  const totalWidth = leftPad + data.length * (barWidth + gap);
  const ticks = [0, 0.5, 1].map((ratio) => Math.round(maxVal * ratio));
  const activePoint = activeIndex !== null ? data[activeIndex] : null;

  const formatTick = (tick: number) => {
    if (tick === 0) return '₹0';
    if (tick % 1000 === 0) return `₹${tick / 1000}k`;
    return `₹${(tick / 1000).toFixed(1)}k`;
  };

  return (
    <div className="relative">
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${totalWidth} ${topPad + chartHeight + bottomPad}`}
          className="w-full min-w-[440px]"
          role="img"
          aria-label={`7-day IST ${metric} trend bar chart`}
        >
          {ticks.map((tick) => {
            const y = topPad + chartHeight - (tick / maxVal) * chartHeight;
            return (
              <g key={tick}>
                <line
                  x1={leftPad - 8}
                  x2={totalWidth - 8}
                  y1={y}
                  y2={y}
                  stroke="#E3E7EE"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={leftPad - 14}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  {formatTick(tick)}
                </text>
              </g>
            );
          })}

          {data.map((point, index) => {
            const value = point[metric];
            const barH = Math.max(4, (value / maxVal) * chartHeight);
            const x = leftPad + index * (barWidth + gap) + 6;
            const y = topPad + chartHeight - barH;
            const isHovered = activeIndex === index;

            return (
              <g
                key={point.date}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex(null)}
                tabIndex={0}
                role="graphics-symbol"
                aria-label={`${point.label}: ${formatINR(value)} across ${point.salesCount} sales`}
                className="cursor-pointer outline-none"
              >
                <rect x={x - 8} y={topPad} width={barWidth + 16} height={chartHeight + bottomPad} fill="transparent" />
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barH}
                  rx={5}
                  fill={metric === 'revenue' ? (isHovered ? '#115E59' : '#0F766E') : isHovered ? '#1E293B' : '#334155'}
                  className="transition-colors duration-150"
                />
                <text
                  x={x + barWidth / 2}
                  y={topPad + chartHeight + 18}
                  textAnchor="middle"
                  className={`text-[11px] ${isHovered ? 'fill-slate-900 font-medium' : 'fill-slate-500'}`}
                >
                  {point.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2 flex min-h-[24px] items-center justify-between text-xs text-slate-500">
        {activePoint ? (
          <span className="tabular-nums text-slate-700">
            <strong className="font-medium text-slate-900">{activePoint.label} (IST)</strong>
            <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
            {metric === 'revenue' ? 'Revenue' : 'Est. Profit'}:{' '}
            <strong className="font-mono font-medium text-slate-900">{formatINR(activePoint[metric])}</strong>
            <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
            {activePoint.salesCount} sales
          </span>
        ) : (
          <span>Hover any bar to inspect daily IST breakdown</span>
        )}
      </div>
    </div>
  );
}
