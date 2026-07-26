import { Link } from 'react-router-dom';
import { useFavorites } from '@/features/favorites/hooks/useFavorites';
import { getPosterUrl, getFallbackPoster } from '@/shared/utils/imageHelpers';
import { Button } from '@/shared/components/Button';
import { Skeleton } from '@/shared/components/Skeleton';
import { ROUTES } from '@/shared/constants/routes';

export default function FavoritesPage() {
  const { items, loading, error, removeItem } = useFavorites();

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-display-md font-display font-semibold text-text-primary mb-8">Favorites</h1>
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
        Favorites
      </h1>
      <p className="text-body text-text-secondary mb-8">
        {error
          ? "We couldn't load your favorites"
          : items.length === 0
            ? 'No favorites yet'
            : `${items.length} favorite${items.length !== 1 ? 's' : ''}`}
      </p>

      {error && (
        <div className="mb-6 p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="py-16 text-center">
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto text-text-muted mb-4">
            <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
          </svg>
          <p className="text-body text-text-muted mb-4">No favorites yet</p>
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
                className="absolute top-2 right-2 p-1.5 rounded-full bg-surface-overlay backdrop-blur-sm text-red-400 opacity-0 group-hover:opacity-100 hover:bg-red-500/80 hover:text-white transition-all duration-fast"
                aria-label={`Remove ${item.title} from favorites`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}