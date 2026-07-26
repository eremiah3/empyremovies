import { useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useMovieDetails } from '@/features/movie-details/hooks/useMovieDetails';
import { getBackdropUrl, getPosterUrl, getProfileUrl, getFallbackBackdrop, getFallbackPoster } from '@/shared/utils/imageHelpers';
import { formatRuntime, formatDate, formatVoteAverage } from '@/shared/utils/formatters';
import { usePremiumStore } from '@/features/premium/store/premiumStore';
import { shouldHavePremiumAccess } from '@/features/premium/services/earlyAccessService';
import { PremiumGate } from '@/features/premium/components/PremiumGate';
import { InlinePlayer } from '@/features/streaming/components/InlinePlayer';
// import { DownloadButton } from '@/features/streaming/components/DownloadButton';
import { Button } from '@/shared/components/Button';
import { MediaCard } from '@/shared/components/MediaCard';
import { ROUTES } from '@/shared/constants/routes';
import { useFavorites } from '@/features/favorites/hooks/useFavorites';
import { useContinueWatching } from '@/features/continue-watching/hooks/useContinueWatching';
import { useAuthStore } from '@/features/auth/store/authStore';

export default function MovieDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { data: movie, loading, error } = useMovieDetails(id ?? '');
  const user = useAuthStore((state) => state.user);
  const isPremiumId = usePremiumStore((state) => state.isPremium);
  const { checkItem, addItem, removeItem } = useFavorites();
  const { items: continueWatchingItems } = useContinueWatching();
  const [isFavorite, setIsFavorite] = useState(false);
  const [showPlayer, setShowPlayer] = useState(searchParams.get('play') === '1');
  const [showPremiumGate, setShowPremiumGate] = useState(false);
  const playerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (movie && user) {
      checkItem('movie', movie.id).then(setIsFavorite);
    }
  }, [movie, user, checkItem]);

  useEffect(() => {
    if (showPlayer) {
      playerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [showPlayer]);

  const handleToggleFavorite = async () => {
    if (!movie || !user) return;
    if (isFavorite) {
      await removeItem('movie', movie.id);
      setIsFavorite(false);
    } else {
      await addItem('movie', movie.id, movie.title, movie.poster_path);
      setIsFavorite(true);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen">
        <div className="h-[50vh] bg-glass-surface/30 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-surface-dark via-glass-surface/20 to-surface-dark" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div className="h-8 w-1/3 rounded bg-glass-surface/50 animate-shimmer" />
          <div className="h-4 w-2/3 rounded bg-glass-surface/50 animate-shimmer" />
          <div className="h-24 rounded bg-glass-surface/50 animate-shimmer" />
        </div>
      </div>
    );
  }

  if (error || !movie) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <h2 className="text-display-sm font-display text-red-400 mb-4">
          {error ?? 'Movie not found'}
        </h2>
        <Link to={ROUTES.HOME}>
          <Button variant="primary">Back to Home</Button>
        </Link>
      </div>
    );
  }

  const backdropUrl = getBackdropUrl(movie.backdrop_path, 'original');
  const posterUrl = getPosterUrl(movie.poster_path, 'large');
  const premium = isPremiumId(movie.id, 'movie');
  const resumeEntry = continueWatchingItems.find(
    (item) => item.mediaType === 'movie' && item.mediaId === movie.id,
  );

  return (
    <div className="min-h-screen">
      {/* Hero Section */}
      <div className="relative h-[50vh] min-h-[400px] overflow-hidden bg-surface-dark">
        <img
          src={backdropUrl ?? getFallbackBackdrop()}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-50"
        />
        <img
          src={backdropUrl ?? getFallbackBackdrop()}
          alt={movie.title}
          className="relative w-full h-full object-contain"
          onError={(e) => {
            if (e.currentTarget.src !== getFallbackBackdrop()) {
              e.currentTarget.src = getFallbackBackdrop();
            }
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-surface-dark via-surface-dark/60 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-surface-dark/80 via-transparent to-transparent" />
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-40 relative z-10">
        <div className="flex flex-col md:flex-row gap-8">
          {/* Poster */}
          <div className="flex-shrink-0 w-[200px] md:w-[300px]">
            <img
              src={posterUrl ?? getFallbackPoster()}
              alt={movie.title}
              className="w-full rounded-glass-xl shadow-glass-lg"
              onError={(e) => {
                if (e.currentTarget.src !== getFallbackPoster()) {
                  e.currentTarget.src = getFallbackPoster();
                }
              }}
            />
          </div>

          {/* Info */}
          <div className="flex-1 pt-4">
            <div className="flex items-center gap-3 flex-wrap mb-2">
              <span className="px-2 py-0.5 rounded text-body-xs font-semibold uppercase tracking-wider bg-accent/20 text-accent-light border border-accent/30">
                Movie
              </span>
              {premium && (
                <span className="px-2 py-0.5 rounded text-body-xs font-semibold uppercase tracking-wider bg-premium/20 text-premium-light border border-premium/30">
                  Premium
                </span>
              )}
              {movie.release_date && (
                <span className="text-body-sm text-text-secondary">
                  {formatDate(movie.release_date)}
                </span>
              )}
              {movie.runtime && (
                <span className="text-body-sm text-text-secondary">
                  {formatRuntime(movie.runtime)}
                </span>
              )}
              <span className="text-body-sm text-premium-light">
                ★ {formatVoteAverage(movie.vote_average)}
              </span>
            </div>

            <h1 className="text-display-lg md:text-display-xl font-display font-bold text-text-primary">
              {movie.title}
            </h1>

            {movie.tagline && (
              <p className="text-body-lg text-text-secondary italic mt-1">
                {movie.tagline}
              </p>
            )}

            {/* Genres */}
            <div className="flex flex-wrap gap-2 mt-4">
              {movie.genres.map((genre) => (
                <Link
                  key={genre.id}
                  to={`/category/${genre.id}?type=movie`}
                  className="px-3 py-1 rounded-full text-body-xs font-medium bg-glass-surface border border-glass-border text-text-secondary hover:text-text-primary hover:border-glass-border-hover transition-colors"
                >
                  {genre.name}
                </Link>
              ))}
            </div>

            {/* Overview */}
            <p className="mt-6 text-body text-text-secondary leading-relaxed">
              {movie.overview || 'No overview available.'}
            </p>

            {/* Actions */}
            <div className="flex items-center gap-4 mt-6">
              <Button variant="primary" size="lg" onClick={() => {
                // If premium and user doesn't have access, show premium gate
                const hasAccess = shouldHavePremiumAccess(user?.role, user?.subscriptionStatus);
                if (premium && !hasAccess) {
                  setShowPremiumGate(true);
                } else {
                  setShowPlayer(true);
                }
              }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
                {resumeEntry ? 'Resume' : 'Watch Now'}
              </Button>

              {/* Download Button — temporarily hidden */}
              {/*
              <DownloadButton
                tmdbId={movie.id}
                mediaType="movie"
                title={movie.title}
              />
              */}


              {user && (
                <button
                  type="button"
                  onClick={handleToggleFavorite}
                  className="p-3 rounded-glass border border-glass-border bg-glass-surface hover:bg-glass-elevated text-text-secondary hover:text-red-400 transition-all duration-fast"
                  aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill={isFavorite ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    strokeWidth="2"
                    className={isFavorite ? 'text-red-400' : ''}
                  >
                    <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Inline Player */}
        {showPlayer && (
          <div ref={playerRef} className="mt-10 scroll-mt-20">
            <InlinePlayer
              tmdbId={movie.id}
              mediaType="movie"
              title={movie.title}
              posterPath={movie.poster_path}
              backdropPath={movie.backdrop_path}
              resumeSeconds={resumeEntry?.progress}
            />
          </div>
        )}

        {/* Cast */}
        {movie.credits.cast.length > 0 && (
          <section className="mt-12">
            <h2 className="text-display-sm font-display font-semibold text-text-primary mb-6">
              Cast
            </h2>
            <div className="flex gap-4 overflow-x-auto scrollbar-hide pb-4">
              {movie.credits.cast.slice(0, 10).map((person) => (
                <div key={person.id} className="flex-shrink-0 w-[120px] text-center">
                  <div className="w-[120px] h-[120px] rounded-full overflow-hidden bg-surface-card mx-auto mb-2">
                    <img
                      src={getProfileUrl(person.profile_path, 'medium') ?? '/images/profile-fallback.svg'}
                      alt={person.name}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </div>
                  <p className="text-body-sm font-medium text-text-primary line-clamp-1">
                    {person.name}
                  </p>
                  <p className="text-body-xs text-text-muted line-clamp-1">
                    {person.character}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Premium Gate Modal for Free Users */}
        <PremiumGate
          isOpen={showPremiumGate}
          onClose={() => setShowPremiumGate(false)}
        />

        {/* Recommendations */}
        {movie.recommendations && movie.recommendations.results.length > 0 && (
          <section className="mt-12 mb-12">
            <h2 className="text-display-sm font-display font-semibold text-text-primary mb-6">
              You Might Also Like
            </h2>
            <div className="flex gap-3 overflow-x-auto scrollbar-hide pb-4">
              {movie.recommendations.results.slice(0, 10).map((rec) => (
                <MediaCard key={rec.id} item={rec} mediaType="movie" />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
