import { getBackdropUrl, getFallbackBackdrop } from '@/shared/utils/imageHelpers';
import { formatRuntime, formatDate, truncateText } from '@/shared/utils/formatters';
import { cn } from '@/shared/utils/cn';
import type { TMDBEpisode } from '@/shared/types/common';

interface EpisodeListProps {
  episodes: TMDBEpisode[];
  activeEpisode: number;
  onSelectEpisode: (episodeNumber: number) => void;
}

export function EpisodeList({ episodes, activeEpisode, onSelectEpisode }: EpisodeListProps) {
  return (
    <div className="space-y-3">
      {episodes.map((episode) => {
        const isActive = episode.episode_number === activeEpisode;
        const thumbnail = getBackdropUrl(episode.still_path, 'small');

        return (
          <button
            key={episode.id}
            type="button"
            onClick={() => onSelectEpisode(episode.episode_number)}
            className={cn(
              'w-full flex gap-4 p-3 rounded-glass border text-left transition-all duration-fast',
              isActive
                ? 'border-accent bg-accent/10'
                : 'border-glass-border bg-glass-surface hover:border-glass-border-hover hover:bg-glass-elevated',
            )}
          >
            <div className="relative flex-shrink-0 w-[140px] aspect-video rounded-glass overflow-hidden bg-surface-card">
              <img
                src={thumbnail ?? getFallbackBackdrop()}
                alt={episode.name}
                loading="lazy"
                className="w-full h-full object-cover"
                onError={(e) => {
                  if (e.currentTarget.src !== getFallbackBackdrop()) {
                    e.currentTarget.src = getFallbackBackdrop();
                  }
                }}
              />
              {isActive && (
                <div className="absolute inset-0 bg-surface-overlay flex items-center justify-center">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="white">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-body-sm font-semibold text-text-primary">
                  {episode.episode_number}. {episode.name}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-1 text-body-xs text-text-muted">
                {episode.runtime && <span>{formatRuntime(episode.runtime)}</span>}
                {episode.air_date && <span>· {formatDate(episode.air_date)}</span>}
              </div>
              {episode.overview && (
                <p className="mt-1.5 text-body-xs text-text-secondary line-clamp-2">
                  {truncateText(episode.overview, 160)}
                </p>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
