import { useState, useEffect, useRef, useCallback } from 'react';
import { getBackdropUrl, getPosterUrl } from '@/shared/utils/imageHelpers';
import { useContinueWatching } from '@/features/continue-watching/hooks/useContinueWatching';
import { useAuthStore } from '@/features/auth/store/authStore';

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
  const { removeItem, updateProgress } = useContinueWatching();
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [iframeError, setIframeError] = useState(false);
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // ─── Build iframe URL ──────────────────────────────────

  const iframeUrl =
    mediaType === 'movie'
      ? `${VIDEASY_BASE}/movie/${tmdbId}`
      : `${VIDEASY_BASE}/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`;

  const posterUrl = posterPath ? getPosterUrl(posterPath, 'large') : undefined;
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

  // ─── Listen for Videasy postMessage events (progress) ──

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (typeof event.origin !== 'string' || !event.origin.includes('videasy')) return;

      const payload = event.data;
      if (!payload || typeof payload !== 'object') return;

      const data = 'data' in payload && typeof payload.data === 'object' ? payload.data : payload;
      if (!data || typeof data !== 'object') return;

      const record = data as Record<string, unknown>;
      const progress = typeof record.progress === 'number' ? record.progress : undefined;
      const timestamp = typeof record.timestamp === 'number' ? record.timestamp : undefined;
      const duration = typeof record.duration === 'number' ? record.duration : undefined;

      if (progress === undefined && timestamp === undefined && duration === undefined) return;

      // Update continue watching
      if (user && tmdbId && typeof timestamp === 'number' && typeof duration === 'number' && duration > 0) {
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

        // Mark as ended when near the end
        if (duration - timestamp <= 2) {
          if (user && tmdbId) {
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
          }
          onEnded?.();
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [user, tmdbId, mediaType, title, season, episode, posterPath, backdropPath, updateProgress, onEnded]);

  // ─── Handle iframe events ─────────────────────────────

  const handleIframeLoad = useCallback(() => {
    setIframeLoaded(true);
    setIframeError(false);
  }, []);

  const handleIframeError_ = useCallback(() => {
    setIframeError(true);
    setIframeLoaded(true);
  }, []);

  // ─── Resume playback ──────────────────────────────────

  const handleRetry = useCallback(() => {
    setIframeLoaded(false);
    setIframeError(false);
    if (iframeRef.current) {
      iframeRef.current.src = iframeUrl;
    }
  }, [iframeUrl]);

  // ─── Remove from continue watching ────────────────────

  const handleRemoveFromContinueWatching = useCallback(() => {
    if (tmdbId) {
      removeItem(mediaType, tmdbId, season, episode);
    }
    setShowRemoveConfirm(false);
  }, [tmdbId, mediaType, season, episode, removeItem]);

  // ─── Render ───────────────────────────────────────────

  return (
    <>
      {/* Preconnect hint for faster Videasy loading */}
      <link rel="preconnect" href={VIDEASY_BASE} crossOrigin="anonymous" />
      <link rel="dns-prefetch" href={VIDEASY_BASE} />

      <div
        ref={containerRef}
        className="relative w-full aspect-video rounded-glass-xl overflow-hidden group"
      >
        {/* Glassmorphism backdrop */}
        <div className="absolute inset-0 bg-glass-base backdrop-blur-glass-heavy border border-glass-border rounded-glass-xl" />

        {/* Poster / Thumbnail background */}
        {!iframeLoaded && backdropUrl && (
          <div className="absolute inset-0">
            <img
              src={backdropUrl}
              alt={title || ''}
              className="w-full h-full object-cover opacity-40"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-surface-dark/80 via-surface-dark/40 to-transparent" />
          </div>
        )}

        {/* Loading state */}
        {!iframeLoaded && !iframeError && (
          <div className="absolute inset-0 z-10 flex items-center justify-center">
            <div className="text-center">
              <div className="relative w-12 h-12 mx-auto mb-4">
                <div className="absolute inset-0 rounded-full border-2 border-glass-border" />
                <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-accent animate-spin" />
              </div>
              <p className="text-body-sm text-text-secondary">Loading player...</p>
              {backdropUrl && (
                <p className="text-body-xs text-text-muted mt-1">{title || 'Preparing video'}</p>
              )}
            </div>
          </div>
        )}

        {/* Error state */}
        {iframeError && (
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

        {/*
          Videasy iframe - always mounted, hidden until loaded.

          IMPORTANT: no `sandbox` attribute here. Videasy's player actively
          detects iframe sandboxing and refuses to initialize, showing its
          own "Iframe Sandbox Detected" warning instead of the video —
          which is exactly the bug this was causing. The `allow` attribute
          below already grants the permissions the player actually needs
          (autoplay, fullscreen, picture-in-picture); sandbox is not
          required on top of that and was actively breaking playback.
        */}
        <iframe
          ref={iframeRef}
          src={iframeUrl + (resumeSeconds ? `?progress=${Math.floor(resumeSeconds)}` : '')}
          className={`absolute inset-0 w-full h-full border-0 transition-opacity duration-500 ${
            iframeLoaded && !iframeError ? 'opacity-100 z-20' : 'opacity-0 z-0'
          }`}
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          title={title || 'Video player'}
          loading="eager"
          onLoad={handleIframeLoad}
          onError={handleIframeError_}
        />

        {/* Resume badge */}
        {resumeSeconds && resumeSeconds > 0 && iframeLoaded && !iframeError && (
          <div className="absolute top-3 left-3 z-30 px-2 py-1 rounded-full bg-accent/30 backdrop-blur-sm text-body-xs text-accent-light border border-accent/30">
            Resuming from {Math.floor(resumeSeconds / 60)}:{String(Math.floor(resumeSeconds % 60)).padStart(2, '0')}
          </div>
        )}

        {/* Remove from Continue Watching button */}
        <div className="absolute top-3 right-3 z-30 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <button
            type="button"
            onClick={() => setShowRemoveConfirm(true)}
            className="p-2 rounded-full bg-black/40 backdrop-blur-sm border border-glass-border hover:bg-red-500/30 hover:border-red-500/50 transition-all text-white/70 hover:text-red-300"
            title="Remove from Continue Watching"
            aria-label="Remove from Continue Watching"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Remove confirmation tooltip */}
        {showRemoveConfirm && (
          <div className="absolute top-12 right-3 z-40 p-3 rounded-glass bg-glass-surface backdrop-blur-glass-heavy border border-glass-border shadow-glass-lg animate-fade-in">
            <p className="text-body-xs text-text-secondary mb-2 whitespace-nowrap">Remove from your list?</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleRemoveFromContinueWatching}
                className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500/30 transition-colors text-body-xs font-medium"
              >
                Remove
              </button>
              <button
                type="button"
                onClick={() => setShowRemoveConfirm(false)}
                className="px-3 py-1.5 rounded-lg bg-white/10 text-white/70 hover:bg-white/20 transition-colors text-body-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}