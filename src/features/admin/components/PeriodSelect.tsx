const OPTIONS = [
  { label: 'This Week', days: 7 },
  { label: 'This Month', days: 30 },
  { label: 'This Quarter', days: 90 },
];

interface PeriodSelectProps {
  value: number;
  onChange: (days: number) => void;
}

export function PeriodSelect({ value, onChange }: PeriodSelectProps) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="px-3 py-2 rounded-glass bg-glass-surface border border-glass-border text-body-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 cursor-pointer"
    >
      {OPTIONS.map((opt) => (
        <option key={opt.days} value={opt.days}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
