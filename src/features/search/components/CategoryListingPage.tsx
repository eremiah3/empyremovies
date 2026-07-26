import { useParams } from 'react-router-dom';
import { useGenreContent } from '@/features/search/hooks/useGenreContent';
import { MediaCard, MediaCardSkeleton } from '@/shared/components/MediaCard';
import { Button } from '@/shared/components/Button';

export default function CategoryListingPage() {
  const { genreId } = useParams<{ genreId: string }>();
  const { items, genre, loading, loadingMore, error, totalPages, page, loadMore } = useGenreContent(genreId ?? '');

  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="py-16 text-center">
          <p className="text-body text-red-400">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-display-md font-display font-semibold text-text-primary mb-2">
        {genre?.name ?? 'Category'}
      </h1>
      <p className="text-body text-text-secondary mb-8">
        {loading ? 'Loading...' : `${items.length} titles`}
      </p>

      {loading ? (
        <div className="flex flex-wrap gap-5">
          {Array.from({ length: 12 }).map((_, i) => (
            <MediaCardSkeleton key={i} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-body text-text-muted">No titles found in this category.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-5 justify-center sm:justify-start">
            {items.map((item) => (
              <MediaCard key={`${item.id}-${item.media_type ?? 'item'}`} item={item} />
            ))}
          </div>

          {page < totalPages && (
            <div className="flex justify-center mt-8">
              <Button
                variant="secondary"
                size="lg"
                onClick={loadMore}
                disabled={loadingMore}
              >
                {loadingMore ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    Loading...
                  </span>
                ) : (
                  'Load More'
                )}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}