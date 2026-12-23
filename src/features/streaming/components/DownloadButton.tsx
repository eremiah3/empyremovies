import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/shared/components/Button';
import { GlassPanel } from '@/shared/components/GlassPanel';
import {
  type DownloadLink,
  discoverMovieDownloads,
  discoverTVDownloads,
  triggerDownload,
  formatFileSize,
  getQualityTier,
} from '@/features/streaming/services/downloaderService';

const VIDSRC_BASE = 'https://videasy.xyz';

interface DownloadButtonProps {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  season?: number;
  episode?: number;
  /** Movie runtime in minutes — used to estimate real file sizes */
  runtimeMinutes?: number;
  /** TV episode runtime in minutes — used to estimate real file sizes */
  episodeRuntimeMinutes?: number;
  /** Callback to open the inline player without a full page navigation */
  onPlayHere?: () => void;
  className?: string;
}

type DownloadState = 'idle' | 'loading' | 'ready' | 'downloading' | 'download_failed' | 'error';

/**
 * Download phases shown during a download. The server remuxes the source
 * HLS directly through the browser, so we can't read exact byte progress —
 * instead we show an animated phase progression that resolves to a
 * definite "started / check downloads" state (no endless spinner).
 */
type DownloadPhase = 'connecting' | 'remuxing' | 'saving' | 'complete';

const PHASE_STEPS: Record<DownloadPhase, { label: string; detail: string; pct: number }> = {
  connecting: { label: 'Connecting to source', detail: 'Contacting the video server…', pct: 20 },
  remuxing:  { label: 'Preparing video file', detail: 'Converting stream to MP4…', pct: 65 },
  saving:    { label: 'Starting download', detail: 'Saving to your device…', pct: 90 },
  complete:  { label: 'Download started', detail: 'Check your browser downloads folder.', pct: 100 },
};

export function DownloadButton({
  tmdbId,
  mediaType,
  title,
  season,
  episode,
  runtimeMinutes,
  episodeRuntimeMinutes,
  onPlayHere,
  className,
}: DownloadButtonProps) {
  const navigate = useNavigate();
  const [showModal, setShowModal] = useState(false);
  const [state, setState] = useState<DownloadState>('idle');
  const [links, setLinks] = useState<DownloadLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [activeDownload, setActiveDownload] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<'discovered' | 'estimated'>('estimated');
  const [downloadPhase, setDownloadPhase] = useState<DownloadPhase>('connecting');
  const phaseTimerRef = useRef<number | null>(null);

  const handleOpen = useCallback(() => {
    setShowModal(true);
    setState('loading');
    setError(null);
    setLinks([]);
    setActiveDownload(null);
    setDownloadPhase('connecting');
  }, []);

  const handleClose = useCallback(() => {
    setShowModal(false);
    setState('idle');
    setLinks([]);
    setError(null);
    setActiveDownload(null);
    setDownloadPhase('connecting');
    if (phaseTimerRef.current !== null) {
      window.clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
  }, []);

  // Fetch download sources when modal opens
  useEffect(() => {
    if (!showModal) return;

    let cancelled = false;

    async function fetchSources() {
      try {
        let result;
        if (mediaType === 'movie') {
          result = await discoverMovieDownloads(tmdbId, title, runtimeMinutes);
        } else {
          result = await discoverTVDownloads(tmdbId, season ?? 1, episode ?? 1, title, episodeRuntimeMinutes);
        }

        if (cancelled) return;

        if (result.status === 'completed' && result.results && result.results.length > 0) {
          setLinks(result.results);
          setSourceType(result.source || 'estimated');
          setState('ready');
        } else {
          setError(result.error || 'No download sources available for this content.');
          setState('error');
        }
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Failed to load download options';
        setError(message);
        setState('error');
      }
    }

    fetchSources();

    return () => { cancelled = true; };
  }, [showModal, tmdbId, mediaType, season, episode, title, runtimeMinutes, episodeRuntimeMinutes]);

  // Clean up phase timer on unmount
  useEffect(() => {
    return () => {
      if (phaseTimerRef.current !== null) {
        window.clearTimeout(phaseTimerRef.current);
      }
    };
  }, []);

  // Handle download attempt via server remux; the browser receives the
  // Content-Disposition attachment so it saves the file natively.
  const handleDownload = useCallback(
    (link: DownloadLink) => {
      setActiveDownload(link.id);
      setState('downloading');
      setDownloadPhase('connecting');

      // Start the phase progression immediately after the click.
      // connecting → remuxing after 2.5s.
      phaseTimerRef.current = window.setTimeout(() => {
        setDownloadPhase('remuxing');
      }, 2500);
      phaseTimerRef.current = window.setTimeout(() => {
        setDownloadPhase('saving');
      }, 7500);
      phaseTimerRef.current = window.setTimeout(() => {
        setDownloadPhase('complete');
      }, 10500);

      try {
        triggerDownload(link);
        // If triggerDownload threw, we'd land in catch below and show
        // the fallback. On success the phase progression handles the UI.
      } catch {
        setState('download_failed');
        if (phaseTimerRef.current !== null) {
          window.clearTimeout(phaseTimerRef.current);
          phaseTimerRef.current = null;
        }
      }
    },
    [],
  );

  const handleRetry = useCallback(() => {
    setState('loading');
    setError(null);
    setLinks([]);
    setActiveDownload(null);
    setDownloadPhase('connecting');
  }, []);

  // Get embed URL for browser fallback
  const embedUrl = mediaType === 'movie'
    ? `${VIDSRC_BASE}/embed/movie/${tmdbId}`
    : `${VIDSRC_BASE}/embed/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`;

  const handleOpenInBrowser = useCallback(() => {
    window.open(embedUrl, '_blank', 'noopener,noreferrer');
  }, [embedUrl]);

  // Watch the video inline — uses client-side navigation (no full page reload)
  // so the user stays on the same page. Falls back to onPlayHere callback
  // if provided by the parent (e.g. MovieDetailsPage / TVDetailsPage).
  const handlePlayHere = useCallback(() => {
    if (onPlayHere) {
      onPlayHere();
    } else {
      // Client-side navigation to the same page with ?play=1 — no reload.
      navigate(`${window.location.pathname}?play=1`, { replace: true });
    }
  }, [navigate, onPlayHere]);

  const phase = PHASE_STEPS[downloadPhase];

  return (
    <div className={className}>
      <Button variant="secondary" size="lg" onClick={handleOpen}
        leftIcon={
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        }
      >
        Download
      </Button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={handleClose}>
          <div className="w-full max-w-md animate-scale-in" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
            <GlassPanel className="p-6">
              {/* Header */}
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-display-sm font-display font-semibold text-text-primary">Download</h3>
                  <p className="text-body-sm text-text-secondary mt-1 line-clamp-1">{title}</p>
                </div>
                <button type="button" onClick={handleClose} className="p-2 rounded-full hover:bg-glass-surface text-text-secondary hover:text-text-primary transition-colors" aria-label="Close">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>

              {/* Loading state */}
              {state === 'loading' && (
                <div className="text-center py-8">
                  <div className="relative w-12 h-12 mx-auto mb-4">
                    <div className="absolute inset-0 rounded-full border-2 border-glass-border" />
                    <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-accent animate-spin" />
                  </div>
                  <p className="text-body text-text-secondary">Finding download sources...</p>
                  <p className="text-body-xs text-text-muted mt-1">Scanning for available video streams</p>
                </div>
              )}

              {/* Ready state - show quality options */}
              {state === 'ready' && links.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <span className="text-body-xs text-text-muted">Available qualities</span>
                    {sourceType === 'discovered' && (
                      <span className="px-1.5 py-0.5 rounded text-body-2xs font-medium bg-accent/20 text-accent-light border border-accent/30">
                        LIVE
                      </span>
                    )}
                  </div>
                  <div className="space-y-2 max-h-[320px] overflow-y-auto scrollbar-thin">
                    {links.map((link) => {
                      const tier = getQualityTier(link.quality);
                      const isActive = activeDownload === link.id;
                      const isHLS = link.format === 'm3u8' || link.isPlaylist;
                      const isComplete = isActive && downloadPhase === 'complete';

                      return (
                        <button
                          key={link.id}
                          type="button"
                          onClick={() => !isActive && handleDownload(link)}
                          disabled={isActive}
                          className={`w-full flex items-center justify-between p-3 rounded-glass border transition-all duration-fast ${
                            isComplete
                              ? 'bg-emerald-500/10 border-emerald-500/30'
                              : isActive
                                ? 'bg-accent/20 border-accent/50 cursor-wait'
                                : 'bg-glass-surface border-glass-border hover:bg-glass-elevated hover:border-glass-border-hover cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            {/* Quality Badge */}
                            <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-body-sm font-bold ${
                              tier?.badge === 'HD'
                                ? 'bg-accent/20 text-accent-light'
                                : 'bg-glass-surface text-text-secondary'
                            }`}>
                              {link.quality.replace('p', '')}
                            </div>
                            <div className="text-left">
                              <p className="text-body-sm font-medium text-text-primary">
                                {tier?.label || link.quality.toUpperCase()}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5">
                                {link.size && (
                                  <span className="text-body-xs text-text-muted">
                                    {formatFileSize(link.size)}
                                  </span>
                                )}
                                <span className="text-body-xs text-text-muted">
                                  {isHLS ? 'HLS' : link.format.toUpperCase()}
                                </span>
                                {isHLS && (
                                  <span className="text-body-2xs text-premium-light">
                                    (may require player)
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex-shrink-0">
                            {isComplete ? (
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-emerald-400">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            ) : isActive ? (
                              <div className="w-5 h-5 rounded-full border-2 border-glass-border border-t-accent animate-spin" />
                            ) : (
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-text-secondary group-hover:text-text-primary">
                                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                                <polyline points="7 10 12 15 17 10" />
                                <line x1="12" y1="15" x2="12" y2="3" />
                              </svg>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {sourceType === 'estimated' && (
                    <p className="text-body-xs text-text-muted mt-3 text-center">
                      Sizes are estimates. Actual file may vary.
                    </p>
                  )}
                </div>
              )}

              {/* Downloading state — phase-based progress, no endless spinner */}
              {state === 'downloading' && activeDownload && (
                <div className="py-4">
                  <div className="flex items-start gap-4 mb-5">
                    <div className="flex-shrink-0">
                      {downloadPhase === 'complete' ? (
                        <div className="w-12 h-12 rounded-full bg-emerald-500/20 flex items-center justify-center">
                          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-emerald-400">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        </div>
                      ) : (
                        <div className="relative w-12 h-12">
                          <div className="absolute inset-0 rounded-full border-2 border-glass-border" />
                          <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-accent animate-spin" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-body-lg font-semibold text-text-primary mb-0.5">
                        {phase.label}
                      </h4>
                      <p className="text-body text-text-secondary mb-1">
                        {phase.detail}
                      </p>
                      <p className="text-body-xs text-text-muted">
                        {activeDownload ? links.find((l) => l.id === activeDownload)?.filename || '' : ''}
                      </p>
                    </div>
                  </div>

                  {/* Progress bar — determinate-feeling, resolves to 100% */}
                  <div className="w-full h-2 rounded-full bg-glass-surface overflow-hidden mb-2">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-accent to-accent-light transition-all duration-1000 ease-out"
                      style={{ width: `${phase.pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-body-2xs text-text-muted">
                      {phase.pct}%{downloadPhase !== 'complete' ? ' — this may take a moment' : ''}
                    </span>
                    {downloadPhase === 'complete' && (
                      <span className="text-body-2xs text-emerald-400 font-medium">
                        Saved to your device
                      </span>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-center gap-3 mt-5">
                    {downloadPhase === 'complete' ? (
                      <Button variant="primary" size="md" onClick={handleClose}>
                        Done
                      </Button>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={handleClose}>
                        Close
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* Error state */}
              {state === 'error' && (
                <div className="text-center py-8">
                  <div className="w-14 h-14 rounded-full bg-red-500/20 flex items-center justify-center mx-auto mb-4">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-red-400">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                  </div>
                  <h4 className="text-body-lg font-semibold text-text-primary mb-2">Download Unavailable</h4>
                  <p className="text-body text-text-secondary mb-2 max-w-sm mx-auto">
                    {error || 'No download sources could be found for this content.'}
                  </p>
                  <p className="text-body-sm text-text-muted mb-6">
                    Try again later or watch directly on our platform.
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    <Button variant="secondary" size="md" onClick={handleRetry}>
                      Retry
                    </Button>
                    <Button variant="primary" size="md" onClick={handlePlayHere}>
                      Watch Now
                    </Button>
                  </div>
                </div>
              )}

              {/* Download failed - show browser fallback */}
              {state === 'download_failed' && (
                <div className="text-center py-6">
                  <div className="w-14 h-14 rounded-full bg-amber-500/20 flex items-center justify-center mx-auto mb-4">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-amber-400">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                  </div>
                  <h4 className="text-body-lg font-semibold text-text-primary mb-2">Server Capture Unavailable</h4>
                  <p className="text-body text-text-secondary mb-3 max-w-sm mx-auto">
                    This video uses a JavaScript-based player that our server cannot capture directly.
                    You can still watch the video in your browser and use your browser's built-in save feature.
                  </p>
                  <div className="flex flex-col items-center gap-3 mb-4">
                    <Button variant="primary" size="md" onClick={handleOpenInBrowser}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-1.5">
                        <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                        <polyline points="15 3 21 3 21 9" />
                        <line x1="10" y1="14" x2="21" y2="3" />
                      </svg>
                      Open Video in Browser Tab
                    </Button>
                    <p className="text-body-xs text-text-muted">
                      Once the video plays, right-click → Save Video As to download
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-3 mt-2">
                    <Button variant="secondary" size="sm" onClick={handleRetry}>
                      Try Server Capture Again
                    </Button>
                    <Button variant="secondary" size="sm" onClick={handlePlayHere}>
                      Watch Here Instead
                    </Button>
                  </div>
                </div>
              )}
            </GlassPanel>
          </div>
        </div>
      )}
    </div>
  );
}
