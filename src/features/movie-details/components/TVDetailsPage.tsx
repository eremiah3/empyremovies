import { useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useTVDetails } from '@/features/movie-details/hooks/useTVDetails';
import { useTVSeason } from '@/features/movie-details/hooks/useTVSeason';
import { getBackdropUrl, getPosterUrl, getProfileUrl, getFallbackBackdrop, getFallbackPoster } from '@/shared/utils/imageHelpers';
import { formatDate, formatVoteAverage } from '@/shared/utils/formatters';
import { usePremiumStore } from '@/features/premium/store/premiumStore';
import { shouldHavePremiumAccess } from '@/features/premium/services/earlyAccessService';
import { PremiumGate } from '@/features/premium/components/PremiumGate';
import { InlinePlayer } from '@/features/streaming/components/InlinePlayer';
// import { DownloadButton } from '@/features/streaming/components/DownloadButton';
import { EpisodeEndOverlay } from '@/features/streaming/components/EpisodeEndOverlay';
import { SeasonSelector } from '@/features/movie-details/components/SeasonSelector';
import { EpisodeList } from '@/features/movie-details/components/EpisodeList';
import { Button } from '@/shared/components/Button';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { Skeleton } from '@/shared/components/Skeleton';
import { MediaCard } from '@/shared/components/MediaCard';
import { ROUTES } from '@/shared/constants/routes';
import { useAuthStore } from '@/features/auth/store/authStore';
import { useContinueWatching } from '@/features/continue-watching/hooks/useContinueWatching';

type OverlayState = { mode: 'autoplay' } | { mode: 'season-complete' } | null;

export default function TVDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { data: show, loading, error } = useTVDetails(id ?? '');
  const isPremiumId = usePremiumStore((state) => state.isPremium);
  const { items: continueWatchingItems } = useContinueWatching();

  const resumeEntry = continueWatchingItems.find(
    (item) => item.mediaType === 'tv' && item.mediaId === Number(id),
  );

  const [selectedSeason, setSelectedSeason] = useState<number>(
    Number(searchParams.get('season')) || resumeEntry?.season || 1,
  );
  const [selectedEpisode, setSelectedEpisode] = useState<number>(
    Number(searchParams.get('episode')) || resumeEntry?.episode || 1,
  );
  const [showPlayer, setShowPlayer] = useState(searchParams.get('play') === '1');
  const [showPremiumGate, setShowPremiumGate] = useState(false);
  const [overlay, setOverlay] = useState<OverlayState>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const user = useAuthStore((state) => state.user);

  const seasonState = useTVSeason(id ?? '', selectedSeason);

  useEffect(() => {
    if (showPlayer) {
      playerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [showPlayer]);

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

  if (error || !show) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <h2 className="text-display-sm font-display text-red-400 mb-4">
          {error ?? 'TV show not found'}
        </h2>
        <Link to={ROUTES.HOME}>
          <Button variant="primary">Back to Home</Button>
        </Link>
      </div>
    );
  }

  const backdropUrl = getBackdropUrl(show.backdrop_path, 'original');
  const posterUrl = getPosterUrl(show.poster_path, 'large');
  const trailer = show.videos.results.find(
    (v) => v.type === 'Trailer' && v.site === 'YouTube' && v.official,
  );
  const premium = isPremiumId(show.id, 'tv');

  const episodes = seasonState.data?.episodes ?? [];
  const currentIndex = episodes.findIndex((e) => e.episode_number === selectedEpisode);
  const hasNextInSeason = currentIndex >= 0 && currentIndex < episodes.length - 1;
  const hasNextSeason = selectedSeason < show.number_of_seasons;
  const hasPrevInSeason = currentIndex > 0;
  const hasPrevSeason = selectedSeason > 1;
  const canGoNext = hasNextInSeason || hasNextSeason;
  const canGoPrev = hasPrevInSeason || hasPrevSeason;

  function openPlayer(season: number, episode: number) {
    // If premium and user doesn't have access, show premium gate
    const hasAccess = shouldHavePremiumAccess(user?.role, user?.subscriptionStatus);
    if (premium && !hasAccess) {
      setShowPremiumGate(true);
      return;
    }
    setSelectedSeason(season);
    setSelectedEpisode(episode);
    setOverlay(null);
    setShowPlayer(true);
  }

  function goNext() {
    if (hasNextInSeason) {
      setSelectedEpisode(episodes[currentIndex + 1]!.episode_number);
      setOverlay(null);
      return;
    }
    if (hasNextSeason) {
      setSelectedSeason(selectedSeason + 1);
      setSelectedEpisode(1);
      setOverlay(null);
      return;
    }
    setOverlay({ mode: 'season-complete' });
  }

  function goPrev() {
    if (hasPrevInSeason) {
      setSelectedEpisode(episodes[currentIndex - 1]!.episode_number);
      return;
    }
    if (hasPrevSeason) {
      const prevSeasonSummary = show!.seasons.find((s) => s.season_number === selectedSeason - 1);
      setSelectedSeason(selectedSeason - 1);
      setSelectedEpisode(prevSeasonSummary?.episode_count ?? 1);
    }
  }

  function handlePlaybackEnded() {
    setOverlay(canGoNext ? { mode: 'autoplay' } : { mode: 'season-complete' });
  }

  const nextEpisodeInSeason = hasNextInSeason ? episodes[currentIndex + 1] : undefined;
  const nextEpisodeLabel = nextEpisodeInSeason
    ? `S${selectedSeason}E${nextEpisodeInSeason.episode_number}: ${nextEpisodeInSeason.name}`
    : `Season ${selectedSeason + 1}, Episode 1`;

  return (
    <div className="min-h-screen">
      {/* Hero Section */}
      <div className="relative h-[50vh] min-h-[400px]">
        <img
          src={backdropUrl ?? getFallbackBackdrop()}
          alt={show.name}
          className="w-full h-full object-cover"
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
              alt={show.name}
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
                TV Show
              </span>
              {premium && (
                <span className="px-2 py-0.5 rounded text-body-xs font-semibold uppercase tracking-wider bg-premium/20 text-premium-light border border-premium/30">
                  Premium
                </span>
              )}
              {show.first_air_date && (
                <span className="text-body-sm text-text-secondary">
                  {formatDate(show.first_air_date)}
                </span>
              )}
              <span className="text-body-sm text-text-secondary">
                {show.number_of_seasons} Season{show.number_of_seasons !== 1 ? 's' : ''}
              </span>
              <span className="text-body-sm text-premium-light">
                ★ {formatVoteAverage(show.vote_average)}
              </span>
            </div>

            <h1 className="text-display-lg md:text-display-xl font-display font-bold text-text-primary">
              {show.name}
            </h1>

            {show.tagline && (
              <p className="text-body-lg text-text-secondary italic mt-1">
                {show.tagline}
              </p>
            )}

            {/* Genres */}
            <div className="flex flex-wrap gap-2 mt-4">
              {show.genres.map((genre) => (
                <Link
                  key={genre.id}
                  to={`/category/${genre.id}?type=tv`}
                  className="px-3 py-1 rounded-full text-body-xs font-medium bg-glass-surface border border-glass-border text-text-secondary hover:text-text-primary hover:border-glass-border-hover transition-colors"
                >
                  {genre.name}
                </Link>
              ))}
            </div>

            {/* Overview */}
            <p className="mt-6 text-body text-text-secondary leading-relaxed">
              {show.overview || 'No overview available.'}
            </p>

            {/* Created By */}
            {show.created_by.length > 0 && (
              <p className="mt-4 text-body-sm text-text-muted">
                Created by {show.created_by.map((c) => c.name).join(', ')}
              </p>
            )}

            {/* Actions */}
            <div className="flex items-center gap-4 mt-6">
              <Button
                variant="primary"
                size="lg"
                onClick={() => openPlayer(selectedSeason, selectedEpisode)}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
                {resumeEntry ? 'Resume' : 'Watch Now'}
              </Button>

{/* Download Button — temporarily hidden */}
              {/*
              <DownloadButton
                tmdbId={show.id}
                mediaType="tv"
                title={`${show.name} S${selectedSeason}E${selectedEpisode}`}
                season={selectedSeason}
                episode={selectedEpisode}
              />
              */}

            </div>

            {/* Details Grid */}
            <GlassPanel className="mt-8 grid grid-cols-2 sm:grid-cols-3 gap-6">
              <div>
                <p className="text-caption text-text-muted">Seasons</p>
                <p className="text-body-sm text-text-primary mt-1">{show.number_of_seasons}</p>
              </div>
              <div>
                <p className="text-caption text-text-muted">Episodes</p>
                <p className="text-body-sm text-text-primary mt-1">{show.number_of_episodes}</p>
              </div>
            </GlassPanel>
          </div>
        </div>

        {/* Inline Player */}
        {showPlayer && (
          <div ref={playerRef} className="mt-10 scroll-mt-20">
            <div className="relative">
              <InlinePlayer
                tmdbId={show.id}
                mediaType="tv"
                title={`${show.name} — S${selectedSeason}E${selectedEpisode}`}
                posterPath={show.poster_path}
                backdropPath={show.backdrop_path}
                season={selectedSeason}
                episode={selectedEpisode}
                resumeSeconds={
                  resumeEntry?.season === selectedSeason && resumeEntry?.episode === selectedEpisode
                    ? resumeEntry.progress
                    : undefined
                }
                onEnded={handlePlaybackEnded}
              />
              {overlay?.mode === 'autoplay' && (
                <EpisodeEndOverlay
                  mode="autoplay"
                  nextEpisodeLabel={nextEpisodeLabel}
                  onPlayNext={goNext}
                  onCancel={() => setOverlay(null)}
                />
              )}
              {overlay?.mode === 'season-complete' && (
                <EpisodeEndOverlay
                  mode="season-complete"
                  hasNextSeason={hasNextSeason}
                  onNextSeason={goNext}
                  onReplaySeason={() => openPlayer(selectedSeason, 1)}
                  onReturnToDetails={() => {
                    setOverlay(null);
                    setShowPlayer(false);
                  }}
                />
              )}
            </div>

            {/* Previous / Next Episode */}
            <div className="flex items-center justify-between mt-4">
              <Button variant="secondary" onClick={goPrev} disabled={!canGoPrev}>
                ◀ Previous Episode
              </Button>
              {canGoNext ? (
                <Button variant="secondary" onClick={goNext}>
                  Next Episode ▶
                </Button>
              ) : (
                <span className="text-body-sm text-text-muted">End of Season</span>
              )}
            </div>
          </div>
        )}

        {/* Episodes */}
        <section className="mt-12">
          <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
            <h2 className="text-display-sm font-display font-semibold text-text-primary">
              Episodes
            </h2>
            <SeasonSelector
              seasons={show.seasons}
              selectedSeason={selectedSeason}
              onSelectSeason={(season) => {
                setSelectedSeason(season);
                setSelectedEpisode(1);
              }}
            />
          </div>

          {seasonState.loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-[92px] w-full rounded-glass" />
              ))}
            </div>
          ) : seasonState.error || episodes.length === 0 ? (
            <p className="text-body-sm text-text-muted">No episode data available.</p>
          ) : (
            <EpisodeList
              episodes={episodes}
              activeEpisode={showPlayer ? selectedEpisode : -1}
              onSelectEpisode={(episode) => openPlayer(selectedSeason, episode)}
            />
          )}
        </section>

        {/* Cast */}
        {show.credits.cast.length > 0 && (
          <section className="mt-12">
            <h2 className="text-display-sm font-display font-semibold text-text-primary mb-6">
              Cast
            </h2>
            <div className="flex gap-4 overflow-x-auto scrollbar-hide pb-4">
              {show.credits.cast.slice(0, 10).map((person) => (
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
        {show.recommendations && show.recommendations.results.length > 0 && (
          <section className="mt-12 mb-12">
            <h2 className="text-display-sm font-display font-semibold text-text-primary mb-6">
              You Might Also Like
            </h2>
            <div className="flex gap-3 overflow-x-auto scrollbar-hide pb-4">
              {show.recommendations.results.slice(0, 10).map((rec) => (
                <MediaCard key={rec.id} item={rec} mediaType="tv" />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
