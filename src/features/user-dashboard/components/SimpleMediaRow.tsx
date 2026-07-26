import { Link } from 'react-router-dom';
import { getPosterUrl, getFallbackPoster } from '@/shared/utils/imageHelpers';
import { Skeleton } from '@/shared/components/Skeleton';
import type { MediaType } from '@/shared/types/common';

interface SimpleMediaItem {
  id: string;
  mediaId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string | null;
}

interface SimpleMediaRowProps {
  title: string;
  items: SimpleMediaItem[];
  loading: boolean;
  badge?: React.ReactNode;
  emptyMessage: string;
  seeAllTo?: string;
}

export function SimpleMediaRow({ title, items, loading, badge, emptyMessage, seeAllTo }: SimpleMediaRowProps) {
  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-display-sm font-display font-semibold text-text-primary">{title}</h2>
        {seeAllTo && items.length > 0 && (
          <Link to={seeAllTo} className="text-body-sm text-accent-light hover:underline">
            See All
          </Link>
        )}
      </div>

      {loading ? (
        <div className="flex gap-3 overflow-x-auto scrollbar-hide pb-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} variant="poster" className="w-[170px] flex-shrink-0" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-body-sm text-text-muted py-4">{emptyMessage}</p>
      ) : (
        <div className="flex gap-3 overflow-x-auto scrollbar-hide pb-2">
          {items.map((item) => (
            <Link
              key={item.id}
              to={item.mediaType === 'movie' ? `/movie/${item.mediaId}` : `/tv/${item.mediaId}`}
              className="flex-shrink-0 w-[170px] group"
            >
              <div className="relative aspect-[2/3] rounded-glass overflow-hidden bg-surface-card shadow-glass-sm">
                <img
                  src={getPosterUrl(item.posterPath, 'medium') ?? getFallbackPoster()}
                  alt={item.title}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-normal group-hover:scale-105"
                />
                {badge && (
                  <div className="absolute top-2 right-2 w-7 h-7 rounded-full bg-surface-overlay backdrop-blur-sm flex items-center justify-center">
                    {badge}
                  </div>
                )}
              </div>
              <h3 className="mt-2 text-body-sm font-medium text-text-primary line-clamp-1">
                {item.title}
              </h3>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
