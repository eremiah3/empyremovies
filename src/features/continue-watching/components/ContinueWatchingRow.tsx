import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useContinueWatching } from '@/features/continue-watching/hooks/useContinueWatching';
import { getPosterUrl, getFallbackPoster } from '@/shared/utils/imageHelpers';
import { Skeleton } from '@/shared/components/Skeleton';

export function ContinueWatchingRow() {
  const { items, loading, error, removeItem, clearAll } = useContinueWatching();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  if (loading) {
    return (
      <section>
        <h2 className="text-display-sm font-display font-semibold text-text-primary mb-4">
          Continue Watching
        </h2>
        <div className="flex gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} variant="poster" className="w-[160px]" />
          ))}
        </div>
      </section>
    );
  }

  if (error || items.length === 0) return null;

  const handleRemove = (e: React.MouseEvent, item: typeof items[0]) => {
    e.preventDefault();
    e.stopPropagation();
    setRemovingId(item.id);
    removeItem(item.mediaType, item.mediaId, item.season ?? undefined, item.episode ?? undefined);
    setTimeout(() => setRemovingId(null), 300);
  };

  const handleClearAll = async () => {
    setClearing(true);
    await clearAll();
    setClearing(false);
  };

  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-display-sm font-display font-semibold text-text-primary">
          Continue Watching
        </h2>
        <button
          type="button"
          onClick={handleClearAll}
          disabled={clearing}
          className="text-body-xs text-text-muted hover:text-red-300 transition-colors px-2 py-1 -m-1 rounded disabled:opacity-50"
        >
          {clearing ? 'Clearing…' : 'Clear all'}
        </button>
      </div>
      <div className="flex gap-3 overflow-x-auto scrollbar-hide pb-2">
        {items.map((item) => (
          <Link
            key={item.id}
            to={
              item.mediaType === 'movie'
                ? `/movie/${item.mediaId}?play=1`
                : `/tv/${item.mediaId}?play=1&season=${item.season ?? 1}&episode=${item.episode ?? 1}`
            }
            className="flex-shrink-0 w-[160px] group"
          >
            <div className="relative aspect-[2/3] rounded-glass overflow-hidden bg-surface-card shadow-glass-sm">
              <img
                src={getPosterUrl(item.posterPath, 'medium') ?? getFallbackPoster()}
                alt={item.title}
                loading="lazy"
                className="w-full h-full object-cover"
              />
              {/* Progress bar */}
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-surface-overlay">
                <div
                  className="h-full bg-accent transition-all duration-normal"
                  style={{ width: `${item.percentage}%` }}
                />
              </div>
              {/* Hover overlay */}
              <div className="absolute inset-0 bg-surface-overlay opacity-0 group-hover:opacity-100 transition-opacity duration-normal flex items-center justify-center">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="white">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </div>
              {/* Remove button — always visible on touch, hover-revealed on desktop, larger hit target */}
              <div className="absolute top-1.5 right-1.5 z-20 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200">
                <button
                  type="button"
                  onClick={(e) => handleRemove(e, item)}
                  disabled={removingId === item.id}
                  className="p-2 -m-1 rounded-full bg-black/50 backdrop-blur-sm border border-white/10 hover:bg-red-500/40 hover:border-red-500/50 transition-all text-white/70 hover:text-red-300 disabled:opacity-50"
                  title="Remove from Continue Watching"
                  aria-label="Remove from Continue Watching"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>
            <h3 className="mt-2 text-body-sm font-medium text-text-primary line-clamp-1">
              {item.title}
            </h3>
            <p className="text-body-xs text-text-muted">
              {item.percentage}% complete
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}