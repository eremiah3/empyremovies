import { Link } from 'react-router-dom';
import type { TMDBMovie, TMDBTVShow } from '@/shared/types/common';
import { getPosterUrl, getFallbackPoster } from '@/shared/utils/imageHelpers';
import { formatYear, formatVoteAverage } from '@/shared/utils/formatters';
import { cn } from '@/shared/utils/cn';
import { PremiumBadge } from '@/features/premium/components/PremiumBadge';
import { usePremiumStore } from '@/features/premium/store/premiumStore';

interface MediaCardProps {
  item: TMDBMovie | TMDBTVShow;
  mediaType?: 'movie' | 'tv';
  showPremiumBadge?: boolean;
}

function isMovie(item: TMDBMovie | TMDBTVShow): item is TMDBMovie {
  return 'title' in item;
}

export function MediaCard({ item, mediaType, showPremiumBadge = true }: MediaCardProps) {
  const isPremiumId = usePremiumStore((state) => state.isPremium);
  const type = mediaType ?? (isMovie(item) ? 'movie' : 'tv');
  const isPremium = isPremiumId(item.id, type);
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
          isPremium && 'ring-2 ring-premium/60 shadow-premium/20',
          isPremium && 'border-2 border-premium/40', // Gold border for premium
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

        {/* Premium badge */}
        {isPremium && showPremiumBadge && (
          <div className="absolute top-0 left-0 right-0 p-1.5 z-10">
            <PremiumBadge size="sm" />
          </div>
        )}

        {/* Rating badge */}
        <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-surface-overlay backdrop-blur-sm text-body-xs font-semibold text-premium-light z-10">
          ★ {rating}
        </div>

        {/* Premium label overlay */}
        {isPremium && (
          <div className="absolute top-9 left-1.5 z-10">
            <span className="text-body-xs font-bold text-premium-light drop-shadow-lg">
              PREMIUM
            </span>
          </div>
        )}

        {/* Lock icon for premium items */}
        {isPremium && (
          <div className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-premium/90 backdrop-blur-sm flex items-center justify-center shadow-lg z-10 border border-premium-light/30">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
              <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1s3.1 1.39 3.1 3.1v2z" />
            </svg>
          </div>
        )}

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
          {isPremium && (
            <span className="text-body-xs text-premium-light font-semibold">Premium</span>
          )}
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