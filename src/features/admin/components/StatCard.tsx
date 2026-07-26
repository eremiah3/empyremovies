import type { ReactNode } from 'react';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { Skeleton } from '@/shared/components/Skeleton';

type StatColor = 'accent' | 'premium' | 'success' | 'danger' | 'default';

interface StatCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  color?: StatColor;
  loading?: boolean;
  trendPct?: number | null;
  trendLabel?: string;
  sparkline?: number[];
}

const COLOR_MAP: Record<StatColor, { chip: string; text: string; stroke: string }> = {
  accent: { chip: 'bg-accent/15 text-accent-light', text: 'text-accent-light', stroke: 'var(--color-accent)' },
  premium: { chip: 'bg-premium/15 text-premium-light', text: 'text-premium-light', stroke: 'var(--color-premium)' },
  success: { chip: 'bg-success/15 text-success', text: 'text-success', stroke: 'var(--color-success)' },
  danger: { chip: 'bg-red-500/15 text-red-400', text: 'text-red-400', stroke: '#f87171' },
  default: { chip: 'bg-glass-surface text-text-secondary', text: 'text-text-primary', stroke: 'var(--color-text-muted)' },
};

export function StatCard({
  label,
  value,
  icon,
  color = 'default',
  loading = false,
  trendPct,
  trendLabel = 'vs last month',
  sparkline,
}: StatCardProps) {
  const c = COLOR_MAP[color];

  return (
    <GlassPanel className="relative overflow-hidden">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`p-2.5 rounded-lg flex-shrink-0 ${c.chip}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              {icon}
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-body-xs text-text-muted truncate">{label}</p>
            {loading ? (
              <Skeleton className="h-6 w-16 mt-1" />
            ) : (
              <p className={`text-display-sm font-display font-bold ${c.text}`}>{value}</p>
            )}
          </div>
        </div>
        {!loading && sparkline && sparkline.length > 1 && (
          <Sparkline values={sparkline} stroke={c.stroke} />
        )}
      </div>
      {!loading && trendPct !== undefined && trendPct !== null && (
        <div className="flex items-center gap-1.5 mt-3 text-body-xs">
          <span className={`flex items-center gap-0.5 font-medium ${trendPct >= 0 ? 'text-success' : 'text-red-400'}`}>
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              className={trendPct < 0 ? 'rotate-180' : ''}
            >
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
            {Math.abs(trendPct)}%
          </span>
          <span className="text-text-muted">{trendLabel}</span>
        </div>
      )}
    </GlassPanel>
  );
}

function Sparkline({ values, stroke }: { values: number[]; stroke: string }) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const w = 64;
  const h = 28;
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / range) * h;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="flex-shrink-0 opacity-90">
      <polyline points={points} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
