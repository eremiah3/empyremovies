import { useState } from 'react';
import type { TrendSeriesPoint } from '@/features/admin/services/analyticsService';

interface BarChartProps {
  data: TrendSeriesPoint[];
  color?: string;
  formatValue?: (value: number) => string;
  height?: number;
}

const WIDTH = 600;

export function BarChart({
  data,
  color = 'var(--color-premium)',
  formatValue = (v) => String(v),
  height = 220,
}: BarChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center text-body-sm text-text-muted" style={{ height }}>
        No data yet
      </div>
    );
  }

  const padding = { top: 16, right: 12, bottom: 24, left: 12 };
  const innerW = WIDTH - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const maxValue = Math.max(...data.map((d) => d.value), 1);

  const gap = 6;
  const barWidth = data.length > 0 ? innerW / data.length - gap : 0;

  const bars = data.map((d, i) => {
    const barHeight = (d.value / maxValue) * innerH;
    const x = padding.left + i * (barWidth + gap) + gap / 2;
    const y = padding.top + innerH - barHeight;
    return { x, y, barHeight, ...d };
  });

  const hovered = hoverIndex !== null ? bars[hoverIndex] : null;

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${WIDTH} ${height}`} className="w-full" style={{ height }}>
        {[0, 0.25, 0.5, 0.75, 1].map((g) => {
          const y = padding.top + innerH * (1 - g);
          return (
            <line
              key={g}
              x1={padding.left}
              x2={WIDTH - padding.right}
              y1={y}
              y2={y}
              stroke="var(--color-glass-border)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          );
        })}

        {bars.map((b, i) => (
          <rect
            key={i}
            x={b.x}
            y={b.y}
            width={Math.max(barWidth, 2)}
            height={Math.max(b.barHeight, 1)}
            rx="3"
            fill={color}
            opacity={hoverIndex === null || hoverIndex === i ? 1 : 0.45}
            onMouseEnter={() => setHoverIndex(i)}
            onMouseLeave={() => setHoverIndex(null)}
            className="transition-opacity duration-fast cursor-pointer"
          />
        ))}

        {bars.map(
          (b, i) =>
            (i === 0 || i === bars.length - 1 || i === Math.floor(bars.length / 2)) && (
              <text
                key={i}
                x={b.x + barWidth / 2}
                y={height - 6}
                textAnchor="middle"
                fill="var(--color-text-muted)"
                style={{ fontSize: 10 }}
              >
                {b.label}
              </text>
            ),
        )}
      </svg>

      {hovered && (
        <div
          className="absolute pointer-events-none px-2.5 py-1.5 rounded-glass bg-glass-elevated backdrop-blur-glass-heavy border border-glass-border shadow-glass-lg text-body-xs whitespace-nowrap z-10"
          style={{
            left: `${((hovered.x + barWidth / 2) / WIDTH) * 100}%`,
            top: `${(hovered.y / height) * 100}%`,
            transform: 'translate(-50%, -100%)',
            marginTop: -8,
          }}
        >
          <p className="text-text-muted">{hovered.label}</p>
          <p className="text-text-primary font-semibold">{formatValue(hovered.value)}</p>
        </div>
      )}
    </div>
  );
}
