import { Link } from 'react-router-dom';
import type { TMDBMovie, TMDBTVShow } from '@/shared/types/common';
import { getPosterUrl, getFallbackPoster } from '@/shared/utils/imageHelpers';
import { formatYear, formatVoteAverage } from '@/shared/utils/formatters';
import { cn } from '@/shared/utils/cn';

interface MediaCardProps {
  item: TMDBMovie | TMDBTVShow;
  mediaType?: 'movie' | 'tv';
}

function isMovie(item: TMDBMovie | TMDBTVShow): item is TMDBMovie {
  return 'title' in item;
}

export function MediaCard({ item, mediaType }: MediaCardProps) {
  const type = mediaType ?? (isMovie(item) ? 'movie' : 'tv');
  const title = isMovie(item) ? item.title : item.name;
  const year = formatYear(isMovie(item) ? item.release_date : item.first_air_date);
  const rating = formatVoteAverage(item.vote_average);
  const posterUrl = getPosterUrl(item.poster_path, 'medium');
  const linkTo = type === 'movie' ? `/movie/${item.id}` : `/tv/${item.id}`;

  return (
    <Link
      to={linkTo}
      className={cn(
        'group block relative flex-shrink-0 w-[160px] sm:w-[180px]',
        'transition-all duration-normal ease-glass',
        'hover:-translate-y-1',
      )}
    >
      {/* Poster */}
      <div
        className={cn(
          'relative aspect-[2/3] rounded-glass overflow-hidden bg-surface-card shadow-glass-sm group-hover:shadow-glass transition-shadow duration-normal',
        )}
      >
        <img
          src={posterUrl ?? getFallbackPoster()}
          alt={title}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-normal group-hover:scale-105"
          onError={(e) => {
            const target = e.currentTarget;
            if (target.src !== getFallbackPoster()) {
              target.src = getFallbackPoster();
            }
          }}
        />

        {/* Rating badge */}
        <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-surface-overlay backdrop-blur-sm text-body-xs font-semibold text-accent-light z-10">
          ★ {rating}
        </div>

        {/* Hover overlay */}
        <div className="absolute inset-0 bg-surface-overlay opacity-0 group-hover:opacity-100 transition-opacity duration-normal flex items-center justify-center">
          <span className="text-body-sm font-semibold text-text-primary px-3 py-1.5 rounded-glass bg-accent/80 backdrop-blur-sm">
            View Details
          </span>
        </div>
      </div>

      {/* Info */}
      <div className="mt-2 px-0.5">
        <h3 className="text-body-sm font-medium text-text-primary line-clamp-1 group-hover:text-accent transition-colors duration-fast">
          {title}
        </h3>
        <div className="flex items-center gap-2 mt-0.5">
          {year && <p className="text-body-xs text-text-muted">{year}</p>}
        </div>
      </div>
    </Link>
  );
}

export function MediaCardSkeleton() {
  return (
    <div className="flex-shrink-0 w-[160px] sm:w-[180px]">
      <div className="aspect-[2/3] rounded-glass bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50" />
      <div className="mt-2 space-y-1.5 px-0.5">
        <div className="h-3 rounded bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50" />
        <div className="h-2.5 w-1/3 rounded bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50" />
      </div>
    </div>
  );
}