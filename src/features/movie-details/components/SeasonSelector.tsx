import type { TMDBSeason } from '@/shared/types/common';

interface SeasonSelectorProps {
  seasons: TMDBSeason[];
  selectedSeason: number;
  onSelectSeason: (seasonNumber: number) => void;
}

export function SeasonSelector({ seasons, selectedSeason, onSelectSeason }: SeasonSelectorProps) {
  const validSeasons = seasons.filter((s) => s.season_number > 0);

  return (
    <div className="relative inline-block">
      <select
        value={selectedSeason}
        onChange={(e) => onSelectSeason(Number(e.target.value))}
        className="appearance-none px-4 py-2.5 pr-10 rounded-glass bg-glass-surface backdrop-blur-glass border border-glass-border text-text-primary font-medium focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent cursor-pointer"
        aria-label="Select season"
      >
        {validSeasons.map((season) => (
          <option key={season.id} value={season.season_number} className="bg-surface-card text-text-primary">
            Season {season.season_number}
          </option>
        ))}
      </select>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-muted"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </div>
  );
}
