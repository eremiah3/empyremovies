import { Link } from 'react-router-dom';
import { useGenres } from '@/features/search/hooks/useGenres';
import { GlassCard } from '@/shared/components/GlassCard';
import { Skeleton } from '@/shared/components/Skeleton';

export default function CategoriesPage() {
  const { movieGenres, tvGenres, loading, error } = useGenres();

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
        Categories
      </h1>
      <p className="text-body text-text-secondary mb-8">
        Browse movies and TV shows by genre
      </p>

      {/* Special Collections */}
      <section className="mb-12">
        <h2 className="text-display-sm font-display font-semibold text-text-primary mb-6">
          Special Collections
        </h2>
<div className="flex flex-wrap gap-4">
          <Link to="/category/anime?type=movie">
            <GlassCard hover className="px-5 py-3 min-w-[120px] text-center bg-premium/10 border-premium/20">
              <span className="text-body-sm font-medium text-premium-light">Anime</span>
            </GlassCard>
          </Link>
          <Link to="/category/nollywood?type=movie">
            <GlassCard hover className="px-5 py-3 min-w-[120px] text-center bg-accent/10 border-accent/20">
              <span className="text-body-sm font-medium text-accent-light">Nollywood</span>
            </GlassCard>
          </Link>
        </div>
      </section>

      {/* Movie Genres */}
      <section className="mb-12">
        <h2 className="text-display-sm font-display font-semibold text-text-primary mb-6">
          Movie Genres
        </h2>
        {loading ? (
          <div className="flex flex-wrap gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} variant="rectangular" className="w-[140px] h-[60px]" />
            ))}
          </div>
        ) : (
<div className="flex flex-wrap gap-4">
          {movieGenres.map((genre) => (
            <Link key={genre.id} to={`/category/${genre.id}?type=movie`}>
              <GlassCard hover className="px-5 py-3 min-w-[120px] text-center">
                <span className="text-body-sm font-medium text-text-primary">
                  {genre.name}
                </span>
              </GlassCard>
            </Link>
          ))}
        </div>
        )}
      </section>

      {/* TV Genres */}
      <section>
        <h2 className="text-display-sm font-display font-semibold text-text-primary mb-6">
          TV Show Genres
        </h2>
        {loading ? (
          <div className="flex flex-wrap gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} variant="rectangular" className="w-[140px] h-[60px]" />
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            {tvGenres.map((genre) => (
              <Link key={genre.id} to={`/category/${genre.id}?type=tv`}>
                <GlassCard hover className="px-5 py-3 min-w-[120px] text-center">
                  <span className="text-body-sm font-medium text-text-primary">
                    {genre.name}
                  </span>
                </GlassCard>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
