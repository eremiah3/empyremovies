import { Link } from 'react-router-dom';
import { useWatchlist } from '@/features/watchlist/hooks/useWatchlist';
import { getPosterUrl, getFallbackPoster } from '@/shared/utils/imageHelpers';
import { Button } from '@/shared/components/Button';
import { Skeleton } from '@/shared/components/Skeleton';
import { ROUTES } from '@/shared/constants/routes';

export default function WatchlistPage() {
  const { items, loading, error, removeItem } = useWatchlist();

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-display-md font-display font-semibold text-text-primary mb-8">Watchlist</h1>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} variant="poster" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-display-md font-display font-semibold text-text-primary mb-2">
        Watchlist
      </h1>
      <p className="text-body text-text-secondary mb-8">
        {error
          ? "We couldn't load your watchlist"
          : items.length === 0
            ? 'Your watchlist is empty'
            : `${items.length} title${items.length !== 1 ? 's' : ''} saved`}
      </p>

      {error && (
        <div className="mb-6 p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="py-16 text-center">
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto text-text-muted mb-4">
            <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2" />
            <rect x="9" y="3" width="6" height="4" rx="1" />
            <path d="M9 14l2 2 4-4" />
          </svg>
          <p className="text-body text-text-muted mb-4">Nothing saved yet</p>
          <Link to={ROUTES.HOME}>
            <Button variant="primary">Discover Movies</Button>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {items.map((item) => (
            <div key={item.id} className="group relative">
              <Link to={item.mediaType === 'movie' ? `/movie/${item.mediaId}` : `/tv/${item.mediaId}`}>
                <div className="aspect-[2/3] rounded-glass overflow-hidden bg-surface-card shadow-glass-sm">
                  <img
                    src={getPosterUrl(item.posterPath, 'medium') ?? getFallbackPoster()}
                    alt={item.title}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <h3 className="mt-2 text-body-sm font-medium text-text-primary line-clamp-1">
                  {item.title}
                </h3>
                <p className="text-body-xs text-text-muted capitalize">{item.mediaType}</p>
              </Link>
              <button
                type="button"
                onClick={() => removeItem(item.mediaType, item.mediaId)}
                className="absolute top-2 right-2 p-1.5 rounded-full bg-surface-overlay backdrop-blur-sm text-text-primary opacity-0 group-hover:opacity-100 hover:bg-red-500/80 transition-all duration-fast"
                aria-label={`Remove ${item.title} from watchlist`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}