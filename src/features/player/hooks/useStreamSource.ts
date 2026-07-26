import { useState, useEffect, useCallback } from 'react';
import {
  discoverMovieStreams,
  discoverTVStreams,
  getMoviePlayStream,
  getTVPlayStream,
  getSubtitles,
  resolveStreamUrl,
} from '@/features/player/services/streamingService';
import type { StreamPlayResponse, SubtitleTrack } from '@/features/player/types';

interface UseStreamSourceParams {
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  autoDiscover?: boolean;
}

interface UseStreamSourceReturn {
  stream: StreamPlayResponse | null;
  subtitles: SubtitleTrack[];
  loading: boolean;
  error: string | null;
  discover: () => Promise<void>;
  retry: () => Promise<void>;
}

/**
 * Hook to discover and manage streaming sources for any content.
 *
 * Automatically discovers the best stream URL when params change.
 * Provides retry capability for failed discoveries.
 */
export function useStreamSource({
  tmdbId,
  mediaType = 'movie',
  season,
  episode,
  autoDiscover = true,
}: UseStreamSourceParams): UseStreamSourceReturn {
  const [stream, setStream] = useState<StreamPlayResponse | null>(null);
  const [subtitles, setSubtitles] = useState<SubtitleTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const discover = useCallback(async () => {
    if (!tmdbId) return;

    setLoading(true);
    setError(null);

    try {
      // 1. Discover stream source
      let playResult: StreamPlayResponse | null = null;

      if (mediaType === 'movie') {
        playResult = await getMoviePlayStream(tmdbId);
      } else {
        playResult = await getTVPlayStream(tmdbId, season ?? 1, episode ?? 1);
      }

      if (!playResult) {
        // Fallback to discover sources and pick best
        const sources = mediaType === 'movie'
          ? await discoverMovieStreams(tmdbId)
          : await discoverTVStreams(tmdbId, season ?? 1, episode ?? 1);

        if (sources.status === 'error' || !sources.bestSource) {
          throw new Error(sources.error || 'No streaming sources found for this content.');
        }

        playResult = {
          url: resolveStreamUrl(sources.bestSource.url),
          protocol: sources.bestSource.protocol,
          quality: sources.bestSource.quality,
        };
      } else {
        // Resolve relative URLs from the backend against the API base
        if (playResult.url.startsWith('/')) {
          playResult = { ...playResult, url: resolveStreamUrl(playResult.url) };
        }
      }

      setStream(playResult);

      // 2. Fetch subtitles in parallel
      getSubtitles(tmdbId, mediaType, season, episode).then((subResult) => {
        if (subResult.status === 'found') {
          setSubtitles(subResult.tracks);
        }
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to discover stream';
      setError(message);
      setStream(null);
    } finally {
      setLoading(false);
    }
  }, [tmdbId, mediaType, season, episode]);

  useEffect(() => {
    if (autoDiscover && tmdbId) {
      discover();
    }
  }, [autoDiscover, tmdbId, discover]);

  return {
    stream,
    subtitles,
    loading,
    error,
    discover,
    retry: discover,
  };
}
