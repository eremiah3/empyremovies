import { useHomeData } from '@/features/home/hooks/useHomeData';
import { HeroCarousel, HeroCarouselSkeleton } from '@/features/home/components/HeroCarousel';
import { ContentRow } from '@/features/home/components/ContentRow';
import { GenreChipsRow } from '@/features/home/components/GenreChipsRow';
import { ContinueWatchingRow } from '@/features/continue-watching/components/ContinueWatchingRow';
import { useAuthStore } from '@/features/auth/store/authStore';

export default function HomePage() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const {
    trending,
    popularMovies,
    popularTVShows,
    topRatedMovies,
    topRatedTVShows,
    nowPlaying,
    popularAnimation,
    premiumMovies,
    premiumMoviesLoading,
    recommended,
    genres,
    loading,
    error,
  } = useHomeData();

  // Error state for entire page
  if (error && !loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <div className="py-16">
          <h2 className="text-display-sm font-display text-red-400 mb-4">
            Something went wrong
          </h2>
          <p className="text-body text-text-secondary max-w-md mx-auto">
            We couldn't load the content. Please check your internet connection and try again.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Hero Carousel */}
      {loading ? <HeroCarouselSkeleton /> : <HeroCarousel items={trending.slice(0, 6)} />}

      {/* Content Sections */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
        {isAuthenticated && <ContinueWatchingRow />}

        {/* Trending */}
        <ContentRow
          title="Trending This Week"
          items={trending}
          loading={loading}
          error={error}
        />

        {/* Now Playing */}
        <ContentRow
          title="Now Playing"
          items={nowPlaying}
          loading={loading}
          error={error}
          mediaType="movie"
        />

        {/* Popular Movies */}
        <ContentRow
          title="Popular Movies"
          items={popularMovies}
          loading={loading}
          error={error}
          mediaType="movie"
        />

        {/* Popular TV Shows */}
        <ContentRow
          title="Popular TV Shows"
          items={popularTVShows}
          loading={loading}
          error={error}
          mediaType="tv"
        />

        {/* Recommended For You */}
        <ContentRow
          title="Recommended For You"
          items={recommended}
          loading={loading}
          error={error}
        />

        {/* Premium Movies */}
        <ContentRow
          title="Premium"
          items={premiumMovies}
          loading={loading || premiumMoviesLoading}
          error={error}
        />

        {/* Popular Animation */}
        <ContentRow
          title="Popular Animation"
          items={popularAnimation}
          loading={loading}
          error={error}
        />

        {/* Top Rated Movies */}
        <ContentRow
          title="Top Rated Movies"
          items={topRatedMovies}
          loading={loading}
          error={error}
          mediaType="movie"
        />

        {/* Top Rated TV Shows */}
        <ContentRow
          title="Top Rated TV Shows"
          items={topRatedTVShows}
          loading={loading}
          error={error}
          mediaType="tv"
        />

        {/* Browse by Genre */}
        <GenreChipsRow genres={genres} loading={loading} />
      </div>
    </div>
  );
}