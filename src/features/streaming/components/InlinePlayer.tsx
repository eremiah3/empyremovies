import { useState, useEffect, useRef, useCallback } from 'react';
import { getBackdropUrl } from '@/shared/utils/imageHelpers';
import { VideoPlayer } from '@/features/player/components/VideoPlayer';
import { useContinueWatching } from '@/features/continue-watching/hooks/useContinueWatching';
import { useAuthStore } from '@/features/auth/store/authStore';
import { useTokensStore, TOKEN_EARN_INTERVAL } from '@/features/tokens/store/tokensStore';
import { notifyTokensEarned } from '@/features/tokens/components/EarnNotification';
import {
  getMovieManifest,
  getTVManifest,
  getSubtitles,
  resolveStreamUrl,
} from '@/features/player/services/streamingService';
import type { StreamProtocol, SubtitleTrack } from '@/features/player/types';

// ─── Types ────────────────────────────────────────────────

export interface InlinePlayerProps {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title?: string;
  posterPath?: string | null;
  backdropPath?: string | null;
  season?: number;
  episode?: number;
  resumeSeconds?: number;
  onEnded?: () => void;
}

// ─── Constants ───────────────────────────────────────────

// How long the "focus pull" transition plays before the cover unmounts
// and the loading/player layer takes over. Keep this in sync with the
// duration classes below (duration-[420ms]).
const TRANSITION_MS = 420;

// ─── Component ───────────────────────────────────────────

/**
 * Ad-free player.
 *
 * Instead of embedding an external Videasy iframe (which injects third-party
 * ads we cannot control), this component streams through our own server:
 *   1. On play, it asks the backend for a stream URL (FFmpeg capture of the
 *      Videasy source, re-served as MP4).
 *   2. It renders our custom VideoPlayer with full controls — no ads.
 *   3. Continue Watching + token earning are driven by real progress events.
 */
export function InlinePlayer({
  tmdbId,
  mediaType,
  title = '',
  posterPath,
  backdropPath,
  season,
  episode,
  resumeSeconds,
  onEnded,
}: InlinePlayerProps) {
  const user = useAuthStore((state) => state.user);
  const { updateProgress } = useContinueWatching();
  const reportWatchProgress = useTokensStore((state) => state.reportWatchProgress);

  // hasStarted gates the player entirely — nothing is mounted until the
  // user commits to playing. Stream info is fetched on play.
  const [hasStarted, setHasStarted] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false); // drives the focus-pull reveal
  const [streamInfo, setStreamInfo] = useState<{ url: string; protocol: StreamProtocol } | null>(null);
  const [streamLoading, setStreamLoading] = useState(false);
  const [streamError, setStreamError] = useState(false);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [useFallback, setUseFallback] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // ─── Accumulate watch time for token earning ──────────
  const accumulatedWatchRef = useRef(0);
  const lastReportedRef = useRef(0);

  const backdropUrl = backdropPath ? getBackdropUrl(backdropPath, 'original') : undefined;
  const apiBase = import.meta.env.VITE_API_BASE_URL || '';

  // ─── Preconnect to API server for faster stream load ──
  useEffect(() => {
    if (!apiBase) return;

    const preconnect = document.createElement('link');
    preconnect.rel = 'preconnect';
    preconnect.href = apiBase;
    preconnect.crossOrigin = 'anonymous';
    document.head.appendChild(preconnect);

    const dnsPrefetch = document.createElement('link');
    dnsPrefetch.rel = 'dns-prefetch';
    dnsPrefetch.href = apiBase;
    document.head.appendChild(dnsPrefetch);

    return () => {
      document.head.removeChild(preconnect);
      document.head.removeChild(dnsPrefetch);
    };
  }, [apiBase]);

  // ─── Load stream URL from the backend ─────────────────
  const loadStream = useCallback(async () => {
    setStreamLoading(true);
    setStreamError(false);
    try {
      const result =
        mediaType === 'movie'
          ? await getMovieManifest(tmdbId)
          : await getTVManifest(tmdbId, season ?? 1, episode ?? 1);

      if (!result) {
        setStreamError(true);
        return;
      }
      setStreamInfo({ url: resolveStreamUrl(result.url), protocol: result.protocol });
      setFallbackUrl(result.fallbackUrl ?? null);

      // Merge embedded Videasy subtitles (from the decrypted payload) with
      // OpenSubtitles tracks. Embedded tracks are preferred for Nollywood
      // content since external subtitle databases rarely have them.
      const embeddedTracks: SubtitleTrack[] = (result.subtitles ?? [])
        .filter((s) => s && s.file)
        .map((s, idx) => ({
          id: `embedded-${idx}`,
          language: s.label || 'Unknown',
          languageCode: 'en',
          format: 'vtt' as const,
          url: s.file,
          source: 'embedded' as const,
        }));

      // Fetch OpenSubtitles in parallel — don't block playback on them.
      getSubtitles(tmdbId, mediaType, season, episode).then((subResult) => {
        const openSubs = subResult.status === 'found' ? subResult.tracks : [];
        // Deduplicate by language code — embedded wins.
        const seen = new Set(embeddedTracks.map((t) => t.languageCode));
        const merged = [
          ...embeddedTracks,
          ...openSubs.filter((t) => !seen.has(t.languageCode)),
        ];
        setSubtitleTracks(merged);
      }).catch(() => {
        // Subtitles are optional — ignore failures.
        setSubtitleTracks(embeddedTracks);
      });
    } catch {
      setStreamError(true);
    } finally {
      setStreamLoading(false);
    }
  }, [tmdbId, mediaType, season, episode]);

  // ─── Progress + token earning via real player events ──
  const handleProgress = useCallback(
    (currentTime: number, duration: number) => {
      if (!tmdbId || duration <= 0) return;

      const pct = currentTime / duration;
      if (pct > 0.01 && pct < 0.95) {
        updateProgress(mediaType, tmdbId, {
          title,
          progress: currentTime,
          duration,
          posterPath: posterPath || null,
          backdropPath: backdropPath || null,
          season: mediaType === 'tv' ? season : undefined,
          episode: mediaType === 'tv' ? episode : undefined,
        });
      }

      // Token earning
      if (user) {
        const elapsedSinceLast = currentTime - lastReportedRef.current;
        if (elapsedSinceLast >= TOKEN_EARN_INTERVAL) {
          accumulatedWatchRef.current += elapsedSinceLast;
          lastReportedRef.current = currentTime;
          reportWatchProgress(accumulatedWatchRef.current).then((result) => {
            accumulatedWatchRef.current = 0;
            if (result.tokensEarned > 0) {
              notifyTokensEarned(result.tokensEarned);
            }
          });
        }
      }
    },
    [tmdbId, mediaType, title, season, episode, posterPath, backdropPath, user, updateProgress, reportWatchProgress],
  );

  const handleEnded = useCallback(() => {
    onEnded?.();
  }, [onEnded]);

  // ─── Start playback: focus-pull the cover, fetch stream ──
  const handlePlayClick = useCallback(() => {
    setIsTransitioning(true);
    setHasStarted(true);
    // Reset token tracking when playback starts
    lastReportedRef.current = 0;
    accumulatedWatchRef.current = 0;
    // Ask the server for the ad-free stream URL
    loadStream();
    // Keep the transition state for the visual cover reveal.
    window.setTimeout(() => setIsTransitioning(false), TRANSITION_MS);
  }, [loadStream]);

  const handleRetry = useCallback(() => {
    setUseFallback(false);
    setFallbackUrl(null);
    loadStream();
  }, [loadStream]);

  // If the primary Videasy stream fails, fall back to the vidsrc.to embed.
  const handlePlayerError = useCallback(() => {
    if (fallbackUrl && !useFallback) {
      console.warn('[InlinePlayer] Primary stream failed, falling back to vidsrc embed');
      setUseFallback(true);
    }
  }, [fallbackUrl, useFallback]);

  const resumeLabel = resumeSeconds && resumeSeconds > 0
    ? `${Math.floor(resumeSeconds / 60)}:${String(Math.floor(resumeSeconds % 60)).padStart(2, '0')}`
    : null;

  // ─── Render ───────────────────────────────────────────

  return (
    <>
      <div
        ref={containerRef}
        className="relative w-full h-56 min-[400px]:h-64 sm:h-72 md:h-96 lg:h-auto lg:aspect-video rounded-glass-xl overflow-hidden group bg-black"
      >
        {/* ── Cover state: poster + big play button, nothing loaded yet ── */}
        {!hasStarted && (
          <button
            type="button"
            onClick={handlePlayClick}
            disabled={isTransitioning}
            className={`absolute inset-0 z-30 w-full h-full text-left cursor-pointer transition-all ease-[cubic-bezier(0.4,0,0.2,1)] duration-[420ms] ${
              isTransitioning ? 'opacity-0 scale-125 blur-lg' : 'opacity-100 scale-100 blur-0'
            }`}
            aria-label={`Play ${title || 'video'}`}
          >
            <div className="absolute inset-0 overflow-hidden">
              {backdropUrl ? (
                <img
                  src={backdropUrl}
                  alt=""
                  className="w-full h-full object-cover scale-105 transition-transform duration-700 ease-out group-hover:scale-110"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-surface-secondary to-surface-dark" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/10" />
              <div className="absolute inset-0 bg-gradient-to-r from-black/40 via-transparent to-black/10" />
            </div>

            <div className="absolute inset-0 flex items-center justify-center">
              <span className={`relative flex items-center justify-center transition-transform duration-200 ${isTransitioning ? 'scale-[1.35]' : 'scale-100'}`}>
                <span className="absolute w-24 h-24 rounded-full bg-accent/40 animate-ping-slow" />
                <span className="absolute w-20 h-20 rounded-full border border-accent/60 animate-pulse-ring" />
                <span className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/95 shadow-[0_0_30px_rgba(229,9,20,0.5)] flex items-center justify-center transition-transform duration-300 group-hover:scale-110 active:scale-90">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="black" className="ml-1">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              </span>
            </div>

            <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-5">
              {title && (
                <h3 className="text-white font-display font-semibold text-body sm:text-display-sm line-clamp-1 mb-1.5 drop-shadow animate-title-in">
                  {title}
                </h3>
              )}
              {resumeLabel ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent/25 backdrop-blur-sm text-body-xs text-accent-light border border-accent/40">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 6v6l4 2" />
                  </svg>
                  Resume at {resumeLabel}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 backdrop-blur-sm text-body-xs text-white/80 border border-white/20">
                  Click to play
                </span>
              )}
            </div>
          </button>
        )}

        {!hasStarted && (
          <div
            className={`absolute inset-0 z-40 bg-white pointer-events-none transition-opacity duration-150 ${
              isTransitioning ? 'opacity-20' : 'opacity-0'
            }`}
            style={isTransitioning ? { transitionDelay: '80ms' } : undefined}
          />
        )}

        {/* ── Loading state: fetching the ad-free stream URL ── */}
        {hasStarted && streamLoading && !streamInfo && !streamError && (
          <div className="absolute inset-0 z-10 animate-fade-in">
            {backdropUrl && (
              <img
                src={backdropUrl}
                alt=""
                className="absolute inset-0 w-full h-full object-cover opacity-30 blur-sm scale-105"
              />
            )}
            <div className="absolute inset-0 bg-black/60" />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center">
                <div className="relative w-12 h-12 mx-auto mb-4">
                  <div className="absolute inset-0 rounded-full border-2 border-white/15" />
                  <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-accent animate-spin" />
                </div>
                <p className="text-body-sm text-text-secondary">Starting playback…</p>
              </div>
            </div>
          </div>
        )}

        {/* ── Error state with retry ── */}
        {hasStarted && streamError && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface-dark/90 backdrop-blur-sm">
            <div className="text-center px-6">
              <div className="w-14 h-14 rounded-full bg-red-500/20 flex items-center justify-center mx-auto mb-4">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-red-400">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>
              <h3 className="text-display-sm font-semibold text-white mb-2">Playback Error</h3>
              <p className="text-body text-white/60 mb-4 max-w-md">
                This content could not be loaded. It may not be available from the source.
              </p>
              <button
                type="button"
                onClick={handleRetry}
                className="px-4 py-2 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors text-body-sm font-medium"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* ── vidsrc.to fallback embed (when Videasy stream fails) ── */}
        {hasStarted && useFallback && fallbackUrl && (
          <div className="absolute inset-0 z-20 bg-black">
            <iframe
              src={fallbackUrl}
              className="w-full h-full border-0"
              allowFullScreen
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              referrerPolicy="origin"
              title={`${title || 'Video'} (fallback)`}
            />
          </div>
        )}

        {/* ── Ad-free player (custom VideoPlayer, no third-party iframe) ── */}
        {hasStarted && streamInfo && !streamError && !useFallback && (
          <div className="absolute inset-0 z-20">
            <VideoPlayer
              streamUrl={streamInfo.url}
              streamProtocol={streamInfo.protocol}
              title={title}
              posterUrl={backdropUrl ?? undefined}
              autoPlay
              startTime={resumeSeconds}
              subtitleTracks={subtitleTracks}
              onProgress={handleProgress}
              onEnded={handleEnded}
              onError={handlePlayerError}
              className="w-full h-full max-h-full"
            />
          </div>
        )}
      </div>
    </>
  );
}

