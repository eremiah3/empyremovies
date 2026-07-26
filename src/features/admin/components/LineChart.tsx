import { useState, useRef, type MouseEvent } from 'react';
import type { TrendSeriesPoint } from '@/features/admin/services/analyticsService';

interface LineChartProps {
  data: TrendSeriesPoint[];
  color?: string;
  formatValue?: (value: number) => string;
  height?: number;
}

const WIDTH = 600;

export function LineChart({
  data,
  color = 'var(--color-accent)',
  formatValue = (v) => String(v),
  height = 220,
}: LineChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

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
  const stepX = data.length > 1 ? innerW / (data.length - 1) : 0;

  const points = data.map((d, i) => ({
    x: padding.left + i * stepX,
    y: padding.top + innerH - (d.value / maxValue) * innerH,
    ...d,
  }));

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const lastPoint = points[points.length - 1]!;
  const firstPoint = points[0]!;
  const areaPath = `${linePath} L ${lastPoint.x} ${padding.top + innerH} L ${firstPoint.x} ${padding.top + innerH} Z`;

  const handleMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * WIDTH;
    let closest = 0;
    let minDist = Infinity;
    points.forEach((p, i) => {
      const dist = Math.abs(p.x - relX);
      if (dist < minDist) {
        minDist = dist;
        closest = i;
      }
    });
    setHoverIndex(closest);
  };

  const hovered = hoverIndex !== null ? points[hoverIndex] : null;
  const gradientId = `lineChartFill-${color.replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <div className="relative w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${height}`}
        className="w-full"
        style={{ height }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIndex(null)}
      >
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

        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.25" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d={areaPath} fill={`url(#${gradientId})`} stroke="none" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

        {hovered && (
          <>
            <line
              x1={hovered.x}
              x2={hovered.x}
              y1={padding.top}
              y2={padding.top + innerH}
              stroke="var(--color-glass-border-hover)"
              strokeWidth="1"
            />
            <circle cx={hovered.x} cy={hovered.y} r="4" fill={color} stroke="var(--color-surface-dark)" strokeWidth="2" />
          </>
        )}

        {points.map(
          (p, i) =>
            (i === 0 || i === points.length - 1 || i === Math.floor(points.length / 2)) && (
              <text
                key={i}
                x={p.x}
                y={height - 6}
                textAnchor="middle"
                fill="var(--color-text-muted)"
                style={{ fontSize: 10 }}
              >
                {p.label}
              </text>
            ),
        )}
      </svg>

      {hovered && (
        <div
          className="absolute pointer-events-none px-2.5 py-1.5 rounded-glass bg-glass-elevated backdrop-blur-glass-heavy border border-glass-border shadow-glass-lg text-body-xs whitespace-nowrap -translate-x-1/2 z-10"
          style={{
            left: `${(hovered.x / WIDTH) * 100}%`,
            top: `${(hovered.y / height) * 100}%`,
            marginTop: -12,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <p className="text-text-muted">{hovered.label}</p>
          <p className="text-text-primary font-semibold">{formatValue(hovered.value)}</p>
        </div>
      )}
    </div>
  );
}
