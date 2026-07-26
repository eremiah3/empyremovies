import { useRef } from 'react';
import type { TMDBMovie, TMDBTVShow } from '@/shared/types/common';
import { MediaCard, MediaCardSkeleton } from '@/shared/components/MediaCard';
import { cn } from '@/shared/utils/cn';

interface ContentRowProps {
  title: string;
  items: (TMDBMovie | TMDBTVShow)[];
  loading?: boolean;
  error?: string | null;
  mediaType?: 'movie' | 'tv';
}

export function ContentRow({ title, items, loading, error, mediaType }: ContentRowProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const scrollAmount = 600;
    scrollRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
  };

  return (
    <section className="relative">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-display-sm font-display font-semibold text-text-primary">
          {title}
        </h2>
      </div>

      {/* Error state */}
      {error && (
        <div className="py-8 text-center">
          <p className="text-body-sm text-red-400">{error}</p>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && items.length === 0 && (
        <div className="py-8 text-center">
          <p className="text-body-sm text-text-muted">No content available yet.</p>
        </div>
      )}

      {/* Scrollable row */}
      {/* Named group ("group/row") so this row's hover doesn't bleed into
          each MediaCard's own unnamed `group`/`group-hover:` overlay. */}
      <div className="relative group/row">
        {/* Left scroll button */}
        <button
          type="button"
          onClick={() => scroll('left')}
          className={cn(
            'absolute left-0 top-0 bottom-0 z-10 w-12',
            'bg-gradient-to-r from-surface-dark via-surface-dark/80 to-transparent',
            'opacity-0 group-hover/row:opacity-100 transition-opacity duration-fast',
            'flex items-center justify-start pl-2',
            'cursor-pointer',
          )}
          aria-label="Scroll left"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-text-secondary">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>

        {/* Cards container */}
        <div
          ref={scrollRef}
          className="flex gap-3 overflow-x-auto scrollbar-hide pb-2 -mx-4 px-4"
        >
          {loading
            ? Array.from({ length: 8 }).map((_, i) => <MediaCardSkeleton key={i} />)
            : items.map((item) => (
                <MediaCard key={item.id} item={item} mediaType={mediaType} />
              ))}
        </div>

        {/* Right scroll button */}
        <button
          type="button"
          onClick={() => scroll('right')}
          className={cn(
            'absolute right-0 top-0 bottom-0 z-10 w-12',
            'bg-gradient-to-l from-surface-dark via-surface-dark/80 to-transparent',
            'opacity-0 group-hover/row:opacity-100 transition-opacity duration-fast',
            'flex items-center justify-end pr-2',
            'cursor-pointer',
          )}
          aria-label="Scroll right"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-text-secondary">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
      </div>
    </section>
  );
}