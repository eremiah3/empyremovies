import { useState, useEffect, useRef, useCallback } from 'react';
import { getBackdropUrl } from '@/shared/utils/imageHelpers';
import { useContinueWatching } from '@/features/continue-watching/hooks/useContinueWatching';
import { useAuthStore } from '@/features/auth/store/authStore';
import { useTokensStore, TOKEN_EARN_INTERVAL } from '@/features/tokens/store/tokensStore';
import { notifyTokensEarned } from '@/features/tokens/components/EarnNotification';
import { cn } from '@/shared/utils/cn';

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

const VIDEASY_BASE = 'https://player.videasy.net';

// How long the "focus pull" transition plays before the cover unmounts
// and the loading/iframe layer takes over. Keep this in sync with the
// duration classes below (duration-[420ms]).
const TRANSITION_MS = 420;

// ─── Component ───────────────────────────────────────────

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

  // hasStarted gates the iframe entirely — nothing is mounted until the
  // user commits to playing.
  const [hasStarted, setHasStarted] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false); // drives the focus-pull reveal
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [iframeError, setIframeError] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // ─── Custom fullscreen toggle ─────────────────────────

  const toggleContainerFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;

    if (!document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handleChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleChange);
    return () => document.removeEventListener('fullscreenchange', handleChange);
  }, []);

  // ─── Accumulate watch time for token earning ──────────
  const accumulatedWatchRef = useRef(0);
  const lastReportedRef = useRef(0);

  // ─── Build iframe URL ──────────────────────────────────

  const iframeUrl =
    mediaType === 'movie'
      ? `${VIDEASY_BASE}/movie/${tmdbId}`
      : `${VIDEASY_BASE}/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`;

  const backdropUrl = backdropPath ? getBackdropUrl(backdropPath, 'original') : undefined;

  // ─── Preconnect to Videasy for faster load ─────────────

  useEffect(() => {
    const preconnect = document.createElement('link');
    preconnect.rel = 'preconnect';
    preconnect.href = VIDEASY_BASE;
    preconnect.crossOrigin = 'anonymous';
    document.head.appendChild(preconnect);

    const preload = document.createElement('link');
    preload.rel = 'dns-prefetch';
    preload.href = VIDEASY_BASE;
    document.head.appendChild(preload);

    return () => {
      document.head.removeChild(preconnect);
      document.head.removeChild(preload);
    };
  }, []);

  // ─── Fallback progress tracking ────────────────────────
  //
  // The Videasy iframe may send structured postMessage events with
  // timestamp & duration, but not all embeds do. This interval-based
  // fallback writes progress every 15 seconds using wall-clock time
  // so Continue Watching always shows something, and token earning
  // still works for authenticated users.

  const PLAYBACK_STARTED_REF = useRef(0); // when did the user hit play

  // Mark playback start time once the iframe is visible
  useEffect(() => {
    if (hasStarted && PLAYBACK_STARTED_REF.current === 0) {
      PLAYBACK_STARTED_REF.current = Date.now();
    }
  }, [hasStarted]);

  // Polling fallback — saves continue watching progress every 15 s
  useEffect(() => {
    if (!hasStarted || !tmdbId) return;

    const fallbackInterval = setInterval(() => {
      const elapsed = (Date.now() - PLAYBACK_STARTED_REF.current) / 1000; // seconds
      // Estimate duration as 2h for movies, 45min for TV by default
      const estimatedDuration = mediaType === 'movie' ? 7200 : 2700;
      const pct = elapsed / estimatedDuration;

      if (pct > 0.02 && pct < 0.95) {
        updateProgress(
          mediaType,
          tmdbId,
          {
            title,
            progress: elapsed,
            duration: estimatedDuration,
            posterPath: posterPath || null,
            backdropPath: backdropPath || null,
            season: mediaType === 'tv' ? season : undefined,
            episode: mediaType === 'tv' ? episode : undefined,
          },
        );
      }

      // Token earning
      if (user) {
        const elapsedSinceLast = elapsed - lastReportedRef.current;
        if (elapsedSinceLast >= TOKEN_EARN_INTERVAL) {
          accumulatedWatchRef.current += elapsedSinceLast;
          lastReportedRef.current = elapsed;
          reportWatchProgress(accumulatedWatchRef.current).then((result) => {
            accumulatedWatchRef.current = 0;
            if (result.tokensEarned > 0) {
              notifyTokensEarned(result.tokensEarned);
            }
          });
        }
      }
    }, 15000);

    return () => clearInterval(fallbackInterval);
  }, [hasStarted, tmdbId, mediaType, title, season, episode, posterPath, backdropPath, user, updateProgress, reportWatchProgress]);

  // ─── Listen for Videasy postMessage events (progress) ──

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (typeof event.origin !== 'string' || !event.origin.includes('videasy')) return;

      const payload = event.data;
      if (!payload || typeof payload !== 'object') return;

      const data = 'data' in payload && typeof payload.data === 'object' ? payload.data : payload;
      if (!data || typeof data !== 'object') return;

      const record = data as Record<string, unknown>;
      const timestamp = typeof record.timestamp === 'number' ? record.timestamp : undefined;
      const duration = typeof record.duration === 'number' ? record.duration : undefined;

      if (timestamp === undefined && duration === undefined) return;

      // Only use videasy messages if they actually send meaningful data
      if (tmdbId && typeof timestamp === 'number' && typeof duration === 'number' && duration > 0) {
        const pct = timestamp / duration;
        if (pct > 0.01 && pct < 0.95) {
          updateProgress(
            mediaType,
            tmdbId,
            {
              title,
              progress: timestamp,
              duration,
              posterPath: posterPath || null,
              backdropPath: backdropPath || null,
              season: mediaType === 'tv' ? season : undefined,
              episode: mediaType === 'tv' ? episode : undefined,
            },
          );
        }

        if (duration - timestamp <= 2) {
          updateProgress(
            mediaType,
            tmdbId,
            {
              title,
              progress: 1,
              duration,
              posterPath: posterPath || null,
              backdropPath: backdropPath || null,
              season: mediaType === 'tv' ? season : undefined,
              episode: mediaType === 'tv' ? episode : undefined,
            },
          );
          onEnded?.();
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [tmdbId, mediaType, title, season, episode, posterPath, backdropPath, updateProgress, onEnded]);

  // ─── Handle iframe events ─────────────────────────────

  const handleIframeLoad = useCallback(() => {
    setIframeLoaded(true);
    setIframeError(false);
  }, []);

  const handleIframeError_ = useCallback(() => {
    setIframeError(true);
    setIframeLoaded(true);
  }, []);

  // ─── Start playback: focus-pull the cover, then mount iframe ──

  const handlePlayClick = useCallback(() => {
    setIsTransitioning(true);
    // Reset token tracking when playback starts
    lastReportedRef.current = 0;
    accumulatedWatchRef.current = 0;
    // Let the focus-pull play out before the cover fully unmounts and
    // the loading/iframe layer takes over.
    window.setTimeout(() => setHasStarted(true), TRANSITION_MS);
  }, []);

  const handleRetry = useCallback(() => {
    setIframeLoaded(false);
    setIframeError(false);
    if (iframeRef.current) {
      iframeRef.current.src = iframeUrl + (resumeSeconds ? `?progress=${Math.floor(resumeSeconds)}` : '');
    }
  }, [iframeUrl, resumeSeconds]);

  const resumeLabel = resumeSeconds && resumeSeconds > 0
    ? `${Math.floor(resumeSeconds / 60)}:${String(Math.floor(resumeSeconds % 60)).padStart(2, '0')}`
    : null;

  // ─── Render ───────────────────────────────────────────

  return (
    <>
      <link rel="preconnect" href={VIDEASY_BASE} crossOrigin="anonymous" />
      <link rel="dns-prefetch" href={VIDEASY_BASE} />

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

        {hasStarted && !iframeLoaded && !iframeError && (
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

        {hasStarted && iframeError && (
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

        {hasStarted && (
          <iframe
            ref={iframeRef}
            src={iframeUrl + (resumeSeconds ? `?progress=${Math.floor(resumeSeconds)}` : '')}
            className={`absolute inset-0 w-full h-full border-0 transition-opacity duration-500 ${
              iframeLoaded && !iframeError ? 'opacity-100 z-20' : 'opacity-0 z-0'
            }`}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            title={title || 'Video player'}
            loading="eager"
            onLoad={handleIframeLoad}
            onError={handleIframeError_}
          />
        )}

        {/* ── Custom Fullscreen Button ── */}
        {hasStarted && iframeLoaded && !iframeError && (
          <button
            type="button"
            onClick={toggleContainerFullscreen}
            className={cn(
              'absolute top-3 right-3 z-30',
              'w-9 h-9 rounded-lg flex items-center justify-center',
              'bg-black/40 backdrop-blur-sm border border-white/10',
              'opacity-0 group-hover:opacity-100 transition-opacity duration-200',
              'hover:bg-black/60 hover:border-white/20',
            )}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M8 3v3a2 2 0 01-2 2H3m18 0h-3a2 2 0 01-2-2V3m0 18v-3a2 2 0 012-2h3M3 16h3a2 2 0 012 2v3" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3" />
              </svg>
            )}
          </button>
        )}
      </div>
    </>
  );
}