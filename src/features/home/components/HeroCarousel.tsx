import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import type { TMDBMovie, TMDBTVShow } from '@/shared/types/common';
import { getBackdropUrl, getFallbackBackdrop } from '@/shared/utils/imageHelpers';
import { formatYear, truncateText } from '@/shared/utils/formatters';
import { cn } from '@/shared/utils/cn';
import { Button } from '@/shared/components/Button';

interface HeroCarouselProps {
  items: (TMDBMovie | TMDBTVShow)[];
}

function isMovie(item: TMDBMovie | TMDBTVShow): item is TMDBMovie {
  return 'title' in item;
}

export function HeroCarousel({ items }: HeroCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);

  const goToSlide = useCallback(
    (index: number) => {
      if (isTransitioning) return;
      setIsTransitioning(true);
      setCurrentIndex(index);
      setTimeout(() => setIsTransitioning(false), 600);
    },
    [isTransitioning],
  );

  const goNext = useCallback(() => {
    goToSlide((currentIndex + 1) % items.length);
  }, [currentIndex, items.length, goToSlide]);

  const goPrev = useCallback(() => {
    goToSlide((currentIndex - 1 + items.length) % items.length);
  }, [currentIndex, items.length, goToSlide]);

  // Auto-rotate
  useEffect(() => {
    if (items.length <= 1) return;
    const timer = setInterval(goNext, 6000);
    return () => clearInterval(timer);
  }, [goNext, items.length]);

  if (items.length === 0) return null;

  const currentItem = items[currentIndex];
  if (!currentItem) return null;

  const title = isMovie(currentItem) ? currentItem.title : currentItem.name;
  const year = formatYear(
    isMovie(currentItem) ? currentItem.release_date : currentItem.first_air_date,
  );
  const overview = truncateText(currentItem.overview, 200);
  const backdropUrl = getBackdropUrl(currentItem.backdrop_path, 'original');
  const type = isMovie(currentItem) ? 'movie' : 'tv';
  const linkTo = `/${type}/${currentItem.id}`;

  return (
    <div className="relative w-full h-[calc(100vh-4rem)] min-h-[500px] overflow-hidden group">
      {/* Backdrop image */}
      <div className="absolute inset-0 transition-opacity duration-cinematic ease-cinematic">
        <img
          src={backdropUrl ?? getFallbackBackdrop()}
          alt={title}
          className="w-full h-full object-cover object-top"
          onError={(e) => {
            const target = e.currentTarget;
            if (target.src !== getFallbackBackdrop()) {
              target.src = getFallbackBackdrop();
            }
          }}
        />
        {/* Gradient overlays */}
        <div className="absolute inset-0 bg-gradient-to-t from-surface-dark via-surface-dark/60 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-surface-dark/80 via-transparent to-transparent" />
      </div>

      {/* Content */}
      <div className="relative z-10 h-full flex items-end pb-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          <div className="max-w-2xl animate-fade-in">
            {/* Badge */}
            <div className="flex items-center gap-3 mb-3">
              <span className="px-2 py-0.5 rounded text-body-xs font-semibold uppercase tracking-wider bg-accent/20 text-accent-light border border-accent/30">
                {type === 'movie' ? 'Movie' : 'TV Show'}
              </span>
              {year && (
                <span className="text-body-sm text-text-secondary">{year}</span>
              )}
              <span className="text-body-sm text-premium-light">
                ★ {currentItem.vote_average.toFixed(1)}
              </span>
            </div>

            {/* Title */}
            <h1 className="text-display-md sm:text-display-lg lg:text-display-xl font-display font-bold text-text-primary leading-tight">
              {title}
            </h1>

            {/* Overview */}
            {overview && (
              <p className="mt-4 text-body text-text-secondary leading-relaxed max-w-xl line-clamp-3">
                {overview}
              </p>
            )}

            {/* CTA */}
            <div className="mt-6 flex items-center gap-4">
              <Link to={linkTo}>
                <Button variant="primary" size="lg">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                  View Details
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation arrows */}
      {items.length > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            className="absolute left-4 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-glass-surface/60 backdrop-blur-sm border border-glass-border text-text-primary hover:bg-glass-surface transition-all duration-fast opacity-0 group-hover:opacity-100"
            aria-label="Previous slide"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={goNext}
            className="absolute right-4 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-glass-surface/60 backdrop-blur-sm border border-glass-border text-text-primary hover:bg-glass-surface transition-all duration-fast opacity-0 group-hover:opacity-100"
            aria-label="Next slide"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>
        </>
      )}

      {/* Dots */}
      {items.length > 1 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
          {items.slice(0, 6).map((_, index) => (
            <button
              key={index}
              type="button"
              onClick={() => goToSlide(index)}
              className={cn(
                'w-2 h-2 rounded-full transition-all duration-normal',
                index === currentIndex
                  ? 'bg-accent w-6'
                  : 'bg-text-muted/50 hover:bg-text-muted',
              )}
              aria-label={`Go to slide ${index + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function HeroCarouselSkeleton() {
  return (
    <div className="relative w-full h-[calc(100vh-4rem)] min-h-[500px] bg-surface-dark">
      <div className="absolute inset-0 bg-glass-surface/30 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-surface-dark via-glass-surface/20 to-surface-dark" />
      <div className="absolute bottom-16 left-4 sm:left-8 lg:left-16 max-w-2xl space-y-4">
        <div className="h-4 w-24 rounded bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50" />
        <div className="h-10 w-3/4 rounded bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50" />
        <div className="h-6 w-1/2 rounded bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50" />
        <div className="h-12 w-36 rounded-glass bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50" />
      </div>
    </div>
  );
}