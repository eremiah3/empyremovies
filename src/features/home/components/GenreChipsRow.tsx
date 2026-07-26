import { Link } from 'react-router-dom';
import type { TMDBGenre } from '@/shared/types/common';

interface GenreChipsRowProps {
  genres: TMDBGenre[];
  loading?: boolean;
}

export function GenreChipsRow({ genres, loading }: GenreChipsRowProps) {
  return (
    <section>
      <h2 className="text-display-sm font-display font-semibold text-text-primary mb-4">
        Browse by Genre
      </h2>
      <div className="flex gap-3 overflow-x-auto scrollbar-hide pb-2">
        {loading
          ? Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="flex-shrink-0 w-28 h-11 rounded-full bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50"
              />
            ))
          : genres.map((genre) => (
              <Link
                key={genre.id}
                to={`/category/${genre.id}?type=movie`}
                className="flex-shrink-0 px-5 py-2.5 rounded-full bg-glass-surface border border-glass-border text-body-sm font-medium text-text-secondary hover:text-text-primary hover:border-accent/40 hover:bg-accent/10 transition-colors duration-fast"
              >
                {genre.name}
              </Link>
            ))}
      </div>
    </section>
  );
}
