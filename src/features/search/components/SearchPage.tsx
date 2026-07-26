import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSearch } from '@/features/search/hooks/useSearch';
import { MediaCard, MediaCardSkeleton } from '@/shared/components/MediaCard';
import { Input } from '@/shared/components/Input';
import { SEARCH_MIN_CHARS } from '@/shared/constants/config';

export default function SearchPage() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const { results, loading, error, hasSearched } = useSearch(query);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Search Header */}
      <div className="mb-8">
        <h1 className="text-display-md font-display font-semibold text-text-primary mb-2">
          Search
        </h1>
        <p className="text-body text-text-secondary mb-6">
          Find movies and TV shows you love
        </p>
        <div className="max-w-xl">
          <Input
            type="search"
            placeholder="Search for movies or TV shows..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Initial state */}
      {!hasSearched && !loading && query.length < SEARCH_MIN_CHARS && (
        <div className="py-16 text-center">
          <svg
            width="64"
            height="64"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className="mx-auto text-text-muted mb-4"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <p className="text-body text-text-muted">
            Type at least {SEARCH_MIN_CHARS} characters to start searching
          </p>
        </div>
      )}

      {/* Loading state */}
      {loading && (
        <div className="flex flex-wrap gap-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <MediaCardSkeleton key={i} />
          ))}
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="py-16 text-center">
          <p className="text-body text-red-400">{error}</p>
        </div>
      )}

      {/* Empty results */}
      {hasSearched && !loading && !error && results.length === 0 && (
        <div className="py-16 text-center">
          <p className="text-body text-text-muted">
            No results found for &ldquo;{query}&rdquo;
          </p>
          <p className="text-body-sm text-text-muted mt-2">
            Try adjusting your search terms
          </p>
        </div>
      )}

      {/* Results */}
      {hasSearched && !loading && !error && results.length > 0 && (
        <div>
          <p className="text-body-sm text-text-secondary mb-4">
            Found {results.length} results for &ldquo;{query}&rdquo;
          </p>
          <div className="flex flex-wrap gap-3">
            {results.map((item) => (
              <MediaCard
                key={`${item.media_type}-${item.id}`}
                item={item}
                mediaType={item.media_type as 'movie' | 'tv' | undefined}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}