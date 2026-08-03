import { useHomeData } from '@/features/home/hooks/useHomeData';
import { HeroCarousel, HeroCarouselSkeleton } from '@/features/home/components/HeroCarousel';
import { ContentRow } from '@/features/home/components/ContentRow';
import { GenreChipsRow } from '@/features/home/components/GenreChipsRow';
import { ContinueWatchingRow } from '@/features/continue-watching/components/ContinueWatchingRow';

export default function HomePage() {
  const {
    trending,
    popularMovies,
    popularTVShows,
    topRatedMovies,
    nowPlaying,
    actionMovies,
    horrorMovies,
    sciFiMovies,
    popularAnimation,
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
        <ContinueWatchingRow />

        {/* 1. Trending This Week */}
        <ContentRow
          title="Trending This Week"
          items={trending}
          loading={loading}
          error={error}
        />

        {/* 2. Hot Today */}
        <ContentRow
          title="Hot Today"
          items={nowPlaying}
          loading={loading}
          error={error}
          mediaType="movie"
        />

        {/* 3. Popular Movies */}
        <ContentRow
          title="Popular Movies"
          items={popularMovies}
          loading={loading}
          error={error}
          mediaType="movie"
        />

        {/* 4. Popular TV Shows */}
        <ContentRow
          title="Popular TV Shows"
          items={popularTVShows}
          loading={loading}
          error={error}
          mediaType="tv"
        />

        {/* 5. Top Rated */}
        <ContentRow
          title="Top Rated"
          items={topRatedMovies}
          loading={loading}
          error={error}
          mediaType="movie"
        />

        {/* 6. Action Movies */}
        <ContentRow
          title="Action Movies"
          items={actionMovies}
          loading={loading}
          error={error}
          mediaType="movie"
        />

        {/* 7. Horror Movies */}
        <ContentRow
          title="Horror Movies"
          items={horrorMovies}
          loading={loading}
          error={error}
          mediaType="movie"
        />

        {/* 8. Sci-Fi Movies */}
        <ContentRow
          title="Sci-Fi Movies"
          items={sciFiMovies}
          loading={loading}
          error={error}
          mediaType="movie"
        />

        {/* 9. Animation */}
        <ContentRow
          title="Animation"
          items={popularAnimation}
          loading={loading}
          error={error}
        />

        {/* Recommended For You */}
        <ContentRow
          title="Recommended For You"
          items={recommended}
          loading={loading}
          error={error}
        />

        {/* Browse by Genre */}
        <GenreChipsRow genres={genres} loading={loading} />
      </div>
    </div>
  );
}