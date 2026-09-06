import { useState, useEffect, useRef, useCallback } from 'react';
import { getBackdropUrl } from '@/shared/utils/imageHelpers';
import { VideoPlayer } from '@/features/player/components/VideoPlayer';
import { useContinueWatching } from '@/features/continue-watching/hooks/useContinueWatching';
import { useAuthStore } from '@/features/auth/store/authStore';
import { useTokensStore, TOKEN_EARN_INTERVAL } from '@/features/tokens/store/tokensStore';
import { notifyTokensEarned } from '@/features/tokens/components/EarnNotification';
import { tmdbService } from '@/shared/services/tmdb';
import {
  getMovieManifest,
  getTVManifest,
  getSubtitles,
  resolveStreamUrl,
} from '@/features/player/services/streamingService';
import type {
  StreamProtocol,
  SubtitleTrack,
  EpisodeSelectorSeason,
  EpisodeSelectorEpisode,
} from '@/features/player/types';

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

const TRANSITION_MS = 420;
const VIDEASY_BASE = 'https://player.videasy.net';

/** Normalize TMDB / IETF language codes for Videasy primaryLanguage */
function normalizeLang(code: string | null | undefined): string {
  if (!code) return '';
  const key = String(code).toLowerCase().trim().replace(/_/g, '-');
  const map: Record<string, string> = {
    yo: 'yo',
    yoruba: 'yo',
    'yo-ng': 'yo',
    ig: 'ig',
    igbo: 'ig',
    'ig-ng': 'ig',
    ha: 'ha',
    hausa: 'ha',
    'ha-ng': 'ha',
    en: 'en',
    eng: 'en',
    english: 'en',
    fr: 'fr',
    french: 'fr',
    es: 'es',
    spanish: 'es',
    ja: 'ja',
    japanese: 'ja',
    ko: 'ko',
    korean: 'ko',
    zh: 'zh',
    chinese: 'zh',
    hi: 'hi',
    hindi: 'hi',
    ar: 'ar',
    arabic: 'ar',
    pt: 'pt',
    de: 'de',
    it: 'it',
    ru: 'ru',
    tr: 'tr',
    sw: 'sw',
  };
  if (map[key]) return map[key];
  const base = key.split('-')[0] ?? '';
  return map[base] || base || '';
}

/**
 * Videasy embed URL with primaryLanguage — this is what correctly selects
 * native audio (Yoruba, Igbo, Japanese, etc.). HLS source API does not.
 */
function buildVideasyEmbedUrl(
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  season: number,
  episode: number,
  primaryLanguage: string,
): string {
  const qs = new URLSearchParams();
  qs.set('autoPlay', 'true');
  qs.set('colour', 'E50914');
  if (primaryLanguage && primaryLanguage !== 'en') {
    qs.set('primaryLanguage', primaryLanguage);
  }
  if (mediaType === 'movie') {
    return `${VIDEASY_BASE}/movie/${tmdbId}?${qs.toString()}`;
  }
  return `${VIDEASY_BASE}/tv/${tmdbId}/${season}/${episode}?${qs.toString()}`;
}

function toB64Url(str: string): string {
  return btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function toProxiedSubtitleUrl(apiBase: string, rawUrl: string): string {
  const absolute = rawUrl.startsWith('http')
    ? rawUrl
    : `${apiBase}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
  return `${apiBase}/api/stream/proxy/subtitle?url=${toB64Url(absolute)}`;
}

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

  const [hasStarted, setHasStarted] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [streamInfo, setStreamInfo] = useState<{ url: string; protocol: StreamProtocol } | null>(
    null,
  );
  const [streamLoading, setStreamLoading] = useState(false);
  const [streamError, setStreamError] = useState(false);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [useFallback, setUseFallback] = useState(false);
  /** When set, play Videasy embed (correct native audio) instead of HLS */
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [originalLanguage, setOriginalLanguage] = useState<string | undefined>();
  const [activeSeason, setActiveSeason] = useState<number>(season ?? 1);
  const [activeEpisode, setActiveEpisode] = useState<number>(episode ?? 1);
  const [seriesSeasons, setSeriesSeasons] = useState<EpisodeSelectorSeason[]>([]);
  const [seasonEpisodesCache, setSeasonEpisodesCache] = useState<
    Record<number, EpisodeSelectorEpisode[]>
  >({});
  const containerRef = useRef<HTMLDivElement>(null);
  const seasonEpisodesCacheRef = useRef<Record<number, EpisodeSelectorEpisode[]>>({});
  const seasonLoadCountRef = useRef(0);

  const accumulatedWatchRef = useRef(0);
  const lastReportedRef = useRef(0);
  const embedWatchAccumRef = useRef(0);
  const embedWatchElapsedRef = useRef(0);

  const backdropUrl = backdropPath ? getBackdropUrl(backdropPath, 'original') : undefined;
  const apiBase = import.meta.env.VITE_API_BASE_URL || '';

  useEffect(() => {
    if (season !== undefined && season !== activeSeason) setActiveSeason(season);
    if (episode !== undefined && episode !== activeEpisode) setActiveEpisode(episode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season, episode]);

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

  useEffect(() => {
    if (mediaType !== 'tv' || !tmdbId) return;
    let cancelled = false;
    tmdbService
      .getTVDetails(tmdbId)
      .then((details) => {
        if (cancelled) return;
        const realSeasons = (details.seasons ?? [])
          .filter((s) => s.season_number >= 1 && s.episode_count > 0)
          .map((s) => ({
            id: s.id,
            seasonNumber: s.season_number,
            name: s.name,
            episodeCount: s.episode_count,
          }));
        setSeriesSeasons(realSeasons);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tmdbId, mediaType]);

  const loadSeasonEpisodes = useCallback(
    async (seasonNumber: number) => {
      if (mediaType !== 'tv' || !tmdbId) return;
      if (seasonEpisodesCacheRef.current[seasonNumber]) return;
      const loadId = ++seasonLoadCountRef.current;
      try {
        const data = await tmdbService.getTVSeason(tmdbId, seasonNumber);
        const eps: EpisodeSelectorEpisode[] = (data.episodes ?? []).map((ep) => ({
          id: ep.id,
          name: ep.name,
          overview: ep.overview ?? null,
          stillPath: ep.still_path,
          airDate: ep.air_date,
          episodeNumber: ep.episode_number,
          seasonNumber: ep.season_number,
          runtime: ep.runtime,
        }));
        if (loadId === seasonLoadCountRef.current) {
          seasonEpisodesCacheRef.current[seasonNumber] = eps;
          setSeasonEpisodesCache((prev) => ({ ...prev, [seasonNumber]: eps }));
        }
      } catch {
        /* non-fatal */
      }
    },
    [tmdbId, mediaType],
  );

  useEffect(() => {
    if (mediaType === 'tv' && tmdbId) loadSeasonEpisodes(activeSeason);
  }, [mediaType, tmdbId, activeSeason, loadSeasonEpisodes]);

  useEffect(() => {
    if (mediaType === 'tv' && tmdbId) loadSeasonEpisodes(season ?? 1);
  }, [mediaType, tmdbId, season, loadSeasonEpisodes]);

  /**
   * Resolve TMDB original_language (source of truth for audio).
   * Never use site Default Language.
   */
  const resolveOriginalLanguage = useCallback(async (): Promise<string> => {
    try {
      if (mediaType === 'movie') {
        const details = await tmdbService.getMovieDetails(tmdbId);
        return normalizeLang(
          (details as { original_language?: string })?.original_language,
        );
      }
      const details = await tmdbService.getTVDetails(tmdbId);
      return normalizeLang(
        (details as { original_language?: string })?.original_language,
      );
    } catch {
      return '';
    }
  }, [mediaType, tmdbId]);

  const loadStream = useCallback(
    async (targetSeason?: number, targetEpisode?: number) => {
      const s = targetSeason ?? activeSeason;
      const e = targetEpisode ?? activeEpisode;
      setStreamLoading(true);
      setStreamError(false);
      setUseFallback(false);
      setEmbedUrl(null);
      setStreamInfo(null);

      const embeddedTracks: SubtitleTrack[] = [];

      try {
        // 1) TMDB original language first
        let lang = await resolveOriginalLanguage();
        setOriginalLanguage(lang || undefined);

        console.log(
          `[InlinePlayer] TMDB ${mediaType} ${tmdbId} original_language=${lang || '(none)'}`,
        );

        // 2) Non-English → Videasy EMBED with primaryLanguage (native audio)
        if (lang && lang !== 'en') {
          const url = buildVideasyEmbedUrl(mediaType, tmdbId, s, e, lang);
          console.log(`[InlinePlayer] Using Videasy embed primaryLanguage=${lang} → ${url}`);
          setEmbedUrl(url);
          setFallbackUrl(
            mediaType === 'movie'
              ? `https://vidsrc.to/embed/movie/${tmdbId}`
              : `https://vidsrc.to/embed/tv/${tmdbId}/${s}/${e}`,
          );
          setStreamLoading(false);
          return;
        }

        // 3) English (or unknown) → HLS custom player
        const result =
          mediaType === 'movie'
            ? await getMovieManifest(tmdbId)
            : await getTVManifest(tmdbId, s, e);

        if (!result) {
          setStreamError(true);
          return;
        }

        // If API returned a non-en originalLanguage we missed, still use embed
        const apiLang = normalizeLang(result.originalLanguage);
        if (apiLang && apiLang !== 'en') {
          lang = apiLang;
          setOriginalLanguage(apiLang);
          const url = buildVideasyEmbedUrl(mediaType, tmdbId, s, e, apiLang);
          console.log(`[InlinePlayer] API lang=${apiLang} → Videasy embed`);
          setEmbedUrl(url);
          setFallbackUrl(result.fallbackUrl ?? null);
          setStreamLoading(false);
          return;
        }

        setStreamInfo({ url: resolveStreamUrl(result.url), protocol: result.protocol });
        setFallbackUrl(result.fallbackUrl ?? null);

        if (Array.isArray(result.subtitles)) {
          for (const sub of result.subtitles) {
            if (!sub?.file) continue;
            const label = String(sub.label || 'English');
            const lower = label.toLowerCase();
            let languageCode = 'en';
            if (lower.includes('yoruba')) languageCode = 'yo';
            else if (lower.includes('igbo')) languageCode = 'ig';
            else if (lower.includes('hausa')) languageCode = 'ha';
            else if (lower.includes('french') || lower.includes('fran')) languageCode = 'fr';
            else if (lower.includes('spanish') || lower.includes('espa')) languageCode = 'es';
            else if (lower.includes('japanese')) languageCode = 'ja';
            else if (lower.includes('korean')) languageCode = 'ko';

            embeddedTracks.push({
              id: `embedded-${languageCode}-${embeddedTracks.length}`,
              language: label,
              languageCode,
              format: 'vtt',
              url: toProxiedSubtitleUrl(apiBase, sub.file),
              source: 'embedded',
            });
          }
        }

        getSubtitles(tmdbId, mediaType, s, e)
          .then((subResult) => {
            const openSubs =
              subResult.status === 'found' ? subResult.tracks.filter((t) => t.url) : [];
            const combined = [...embeddedTracks];
            const existingCodes = new Set(combined.map((t) => t.languageCode));
            for (const subTrack of openSubs) {
              const code = (subTrack.languageCode || 'en').toLowerCase().slice(0, 2);
              if (existingCodes.has(code) && embeddedTracks.length > 0) continue;
              combined.push({
                ...subTrack,
                id: `opensub-${code}-${combined.length}`,
                languageCode: code,
                url: subTrack.url ? toProxiedSubtitleUrl(apiBase, subTrack.url) : subTrack.url,
              });
              existingCodes.add(code);
            }
            setSubtitleTracks(combined);
          })
          .catch(() => setSubtitleTracks(embeddedTracks));
      } catch {
        setStreamError(true);
      } finally {
        setStreamLoading(false);
      }
    },
    [tmdbId, mediaType, activeSeason, activeEpisode, apiBase, resolveOriginalLanguage],
  );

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
          season: mediaType === 'tv' ? activeSeason : undefined,
          episode: mediaType === 'tv' ? activeEpisode : undefined,
        });
      }
      if (user) {
        // Track elapsed time since the last report check. timeupdate fires
        // ~4x/sec, so we accumulate small increments until we hit the
        // 120-second interval, then report the accrued watch time.
        const elapsedSinceLast = currentTime - lastReportedRef.current;
        lastReportedRef.current = currentTime;
        if (elapsedSinceLast > 0 && elapsedSinceLast < 60) {
          accumulatedWatchRef.current += elapsedSinceLast;
          if (accumulatedWatchRef.current >= TOKEN_EARN_INTERVAL) {
            reportWatchProgress(accumulatedWatchRef.current).then((result) => {
              accumulatedWatchRef.current = 0;
              if (result.tokensEarned > 0) notifyTokensEarned(result.tokensEarned);
            });
          }
        }
      }
    },
    [
      tmdbId,
      mediaType,
      title,
      activeSeason,
      activeEpisode,
      posterPath,
      backdropPath,
      user,
      updateProgress,
      reportWatchProgress,
    ],
  );

  const handleEnded = useCallback(() => {
    onEnded?.();
  }, [onEnded]);

  const handlePlayClick = useCallback(() => {
    setIsTransitioning(true);
    setHasStarted(true);
    // Start token tracking from the resume position so we don't award
    // tokens for time the user already watched before.
    lastReportedRef.current = resumeSeconds ?? 0;
    accumulatedWatchRef.current = 0;
    embedWatchAccumRef.current = 0;
    embedWatchElapsedRef.current = resumeSeconds ?? 0;
    loadStream();
    window.setTimeout(() => setIsTransitioning(false), TRANSITION_MS);
  }, [loadStream, resumeSeconds]);

  const handleRetry = useCallback(() => {
    setUseFallback(false);
    setFallbackUrl(null);
    setEmbedUrl(null);
    setOriginalLanguage(undefined);
    loadStream();
  }, [loadStream]);

  const handlePlayerError = useCallback(() => {
    if (fallbackUrl && !useFallback) {
      console.warn('[InlinePlayer] Primary failed, using fallback embed');
      setUseFallback(true);
    }
  }, [fallbackUrl, useFallback]);

  const handleEpisodeSelect = useCallback(
    (nextSeason: number, nextEpisode: number) => {
      setStreamInfo(null);
      setFallbackUrl(null);
      setUseFallback(false);
      setEmbedUrl(null);
      setSubtitleTracks([]);
      setOriginalLanguage(undefined);
      lastReportedRef.current = 0;
      accumulatedWatchRef.current = 0;
      embedWatchAccumRef.current = 0;
      embedWatchElapsedRef.current = 0;
      setActiveSeason(nextSeason);
      setActiveEpisode(nextEpisode);
      loadStream(nextSeason, nextEpisode);
      if (!seasonEpisodesCacheRef.current[nextSeason]) {
        loadSeasonEpisodes(nextSeason);
      }
    },
    [loadStream, loadSeasonEpisodes],
  );

  const resumeLabel =
    resumeSeconds && resumeSeconds > 0
      ? `${Math.floor(resumeSeconds / 60)}:${String(Math.floor(resumeSeconds % 60)).padStart(2, '0')}`
      : null;

  const showEmbed = Boolean(embedUrl && !useFallback);
  const showHls = Boolean(streamInfo && !streamError && !useFallback && !embedUrl);
  const showFallbackIframe = Boolean(useFallback && fallbackUrl);
  const isEmbedMode = showEmbed || showFallbackIframe;

  // Timer-based watch tracking for embed/iframe playback (no HLS progress events).
  // The HLS path uses the video element's timeupdate events; iframes are
  // cross-origin so we can't access their video element — this timer is the
  // only way to track watch time and earn tokens for embed playback.
  useEffect(() => {
    if (!hasStarted || !isEmbedMode) return;

    // Note: resetting accumulators is handled by handlePlayClick/handleEpisodeSelect
    // so we don't wipe the resume position here (embedWatchElapsedRef starts at
    // resumeSeconds ?? 0 when resuming a previous session).

    const timer = window.setInterval(() => {
      // Accumulate 10 seconds of watch time
      embedWatchElapsedRef.current += 10;
      embedWatchAccumRef.current += 10;

      // Report tokens if we've hit the 120s interval
      if (user && embedWatchAccumRef.current >= TOKEN_EARN_INTERVAL) {
        const watchSeconds = embedWatchAccumRef.current;
        embedWatchAccumRef.current = 0;
        reportWatchProgress(watchSeconds).then((result) => {
          if (result.tokensEarned > 0) notifyTokensEarned(result.tokensEarned);
        });
      }

      // Update continue watching with elapsed watch time
      updateProgress(mediaType, tmdbId, {
        title,
        progress: embedWatchElapsedRef.current,
        duration: 0,
        posterPath: posterPath || null,
        backdropPath: backdropPath || null,
        season: mediaType === 'tv' ? activeSeason : undefined,
        episode: mediaType === 'tv' ? activeEpisode : undefined,
      });
    }, 10000);

    return () => {
      window.clearInterval(timer);
    };
  }, [
    hasStarted,
    isEmbedMode,
    user,
    mediaType,
    tmdbId,
    title,
    posterPath,
    backdropPath,
    activeSeason,
    activeEpisode,
    updateProgress,
    reportWatchProgress,
  ]);

  return (
    <>
      <div
        ref={containerRef}
        className="relative w-full h-56 min-[400px]:h-64 sm:h-72 md:h-96 lg:h-auto lg:aspect-video rounded-glass-xl overflow-hidden group bg-black"
      >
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
              <span
                className={`relative flex items-center justify-center transition-transform duration-200 ${
                  isTransitioning ? 'scale-[1.35]' : 'scale-100'
                }`}
              >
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

        {hasStarted && streamLoading && !streamInfo && !embedUrl && !streamError && (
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

        {hasStarted && streamError && !embedUrl && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface-dark/90 backdrop-blur-sm">
            <div className="text-center px-6">
              <h3 className="text-display-sm font-semibold text-white mb-2">Playback Error</h3>
              <p className="text-body text-white/60 mb-4 max-w-md">
                This content could not be loaded.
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

        {/* Videasy embed — primaryLanguage selects native audio */}
        {hasStarted && showEmbed && embedUrl && (
          <div className="absolute inset-0 z-20 bg-black">
            <iframe
              key={embedUrl}
              src={embedUrl}
              className="w-full h-full border-0"
              allowFullScreen
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              referrerPolicy="origin"
              title={`${title || 'Video'} (${originalLanguage || 'embed'})`}
            />
          </div>
        )}

        {/* Fallback embed */}
        {hasStarted && showFallbackIframe && fallbackUrl && (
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

        {/* Custom HLS player — English / unknown language titles */}
        {hasStarted && showHls && streamInfo && (
          <div className="absolute inset-0 z-20">
            <VideoPlayer
              key={`${activeSeason}:${activeEpisode}:hls`}
              streamUrl={streamInfo.url}
              streamProtocol={streamInfo.protocol}
              title={title}
              posterUrl={backdropUrl ?? undefined}
              tmdbId={tmdbId}
              mediaType={mediaType}
              season={mediaType === 'tv' ? activeSeason : undefined}
              episode={mediaType === 'tv' ? activeEpisode : undefined}
              preferredLanguage={originalLanguage}
              autoPlay
              startTime={resumeSeconds}
              subtitleTracks={subtitleTracks}
              seriesSeasons={mediaType === 'tv' ? seriesSeasons : undefined}
              seriesEpisodes={mediaType === 'tv' ? seasonEpisodesCache[activeSeason] : undefined}
              onEpisodeSelect={handleEpisodeSelect}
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