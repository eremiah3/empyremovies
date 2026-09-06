import { useState, useEffect, useRef, useCallback } from 'react';
import { getBackdropUrl, getFallbackBackdrop } from '@/shared/utils/imageHelpers';
import { formatRuntime, formatDate } from '@/shared/utils/formatters';
import type {
  EpisodeSelectorSeason,
  EpisodeSelectorEpisode,
} from '@/features/player/types';

interface EpisodePanelProps {
  isOpen: boolean;
  seasons: EpisodeSelectorSeason[];
  episodes: EpisodeSelectorEpisode[];
  currentSeason: number;
  currentEpisode: number;
  onClose: () => void;
  onSeasonChange: (seasonNumber: number) => void;
  onEpisodeSelect: (seasonNumber: number, episodeNumber: number) => void;
  episodeProgress?: Record<string, number>;
}

/**
 * Premium dark-glassmorphism episode selector overlay.
 * Slides in from the right side of the player, keeping the video visible.
 */
export function EpisodePanel({
  isOpen,
  seasons,
  episodes,
  currentSeason,
  currentEpisode,
  onClose,
  onSeasonChange,
  onEpisodeSelect,
  episodeProgress = {},
}: EpisodePanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [mounted, setMounted] = useState(false);
  const [animPhase, setAnimPhase] = useState<'open' | 'close'>('open');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Handle mount/unmount animation
  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      setAnimPhase('open');
      // Focus the search input after the panel opens
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 300);
      return () => window.clearTimeout(t);
    }

    setAnimPhase('close');
    const t = window.setTimeout(() => setMounted(false), 250);
    return () => window.clearTimeout(t);
  }, [isOpen]);

  // Clear search when the panel opens
  useEffect(() => {
    if (isOpen) setSearchQuery('');
  }, [isOpen]);

  // Clear search when season changes
  useEffect(() => {
    setSearchQuery('');
  }, [currentSeason]);

  // Local filtering — no API calls, instant
  const filteredEpisodes = useCallback(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return episodes;
    return episodes.filter(
      (ep) =>
        ep.name.toLowerCase().includes(q) ||
        ep.episodeNumber.toString().includes(q) ||
        (ep.overview ?? '').toLowerCase().includes(q),
    );
  }, [episodes, searchQuery]);

  if (!mounted) return null;

  const list = filteredEpisodes();
  const isClosing = animPhase === 'close';

  const episodeKey = (season: number, episode: number) => `${season}:${episode}`;

  return (
    <div
      className={`absolute inset-y-0 right-0 z-30 w-[88%] sm:w-[75%] md:w-[45%] lg:w-[38%] xl:w-[34%] max-w-[420px] flex flex-col
        bg-[rgba(10,10,14,0.72)] backdrop-blur-2xl border-l border-white/10
        shadow-glass-xl animate-fade-in
        ${isClosing ? 'animate-episode-panel-close' : 'animate-episode-panel-open'}`}
      style={{
        animationDuration: isClosing ? '250ms' : '280ms',
        animationFillMode: 'both',
        animationTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      role="dialog"
      aria-label="Episodes"
    >
      {/* ── Glass Header (fixed) ── */}
      <div className="flex-shrink-0 flex items-center gap-2 px-4 py-3 border-b border-white/10 bg-white/[0.04] backdrop-blur-xl">
        {/* Season Selector */}
        <div className="relative min-w-[110px] flex-shrink-0">
          <select
            value={currentSeason}
            onChange={(e) => onSeasonChange(Number(e.target.value))}
            className="appearance-none w-full px-3 py-1.5 pr-8 rounded-lg text-body-xs font-semibold
              bg-white/[0.08] border border-white/10 text-white
              hover:bg-white/[0.14] hover:border-white/20
              focus:outline-none focus:border-accent/50
              transition-colors duration-150 cursor-pointer"
            aria-label="Select season"
          >
            {seasons.map((s) => (
              <option key={s.seasonNumber} value={s.seasonNumber} className="bg-[#121212] text-white">
                Season {s.seasonNumber}
              </option>
            ))}
          </select>
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/60 pointer-events-none"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </div>

        {/* Search Box */}
        <div className="relative flex-1 min-w-[90px]">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search episodes…"
            className="w-full pl-8 pr-7 py-1.5 rounded-lg text-body-xs
              bg-white/[0.06] border border-white/10 text-white placeholder:text-white/35
              hover:bg-white/[0.1] hover:border-white/20
              focus:outline-none focus:border-accent/50 focus:bg-white/[0.1]
              transition-colors duration-150"
            aria-label="Search episodes"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-white/40 hover:text-white transition-colors"
              aria-label="Clear search"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="flex-shrink-0 p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors duration-150"
          aria-label="Close episodes"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* ── Scrollable Episode List ── */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2.5 scrollbar-thin">
        {list.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="w-12 h-12 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center mb-3">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-white/40">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </div>
            <p className="text-body-sm text-white/60">No episodes found</p>
            <p className="text-body-xs text-white/35 mt-1">Try a different search term</p>
          </div>
        ) : (
          list.map((episode) => {
            const isActive =
              episode.seasonNumber === currentSeason &&
              episode.episodeNumber === currentEpisode;
            const thumbUrl = getBackdropUrl(episode.stillPath, 'medium');
            const progress = episodeProgress[episodeKey(episode.seasonNumber, episode.episodeNumber)];

            return (
              <button
                key={episode.id}
                type="button"
                onClick={() => onEpisodeSelect(episode.seasonNumber, episode.episodeNumber)}
                className={`
                  relative w-full text-left rounded-xl overflow-hidden transition-all duration-200 group
                  ${
                    isActive
                      ? 'episode-card-active'
                      : 'episode-card'
                  }
                `}
                style={{
                  animationDelay: `${Math.min(episode.episodeNumber * 30, 300)}ms`,
                  animationFillMode: 'both',
                }}
              >
                {/* ── Active (WATCHING) — large hero card ── */}
                {isActive ? (
                  <div className="relative">
                    {/* Large still/thumbnail */}
                    <div className="relative w-full aspect-video overflow-hidden">
                      <img
                        src={thumbUrl ?? getFallbackBackdrop()}
                        alt={episode.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          if (e.currentTarget.src !== getFallbackBackdrop()) {
                            e.currentTarget.src = getFallbackBackdrop();
                          }
                        }}
                      />
                      {/* Dark cinematic gradient */}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0e] via-[#0a0a0e]/45 to-transparent" />

                      {/* WATCHING badge */}
                      <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full
                        bg-accent/90 backdrop-blur-md border border-white/20 text-white text-body-2xs font-bold tracking-wider uppercase shadow-lg">
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-white" />
                        </span>
                        Watching
                      </span>

                      {/* Episode number */}
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md border border-white/15 text-white/90 text-body-xs font-bold tabular-nums">
                        {episode.seasonNumber}x{String(episode.episodeNumber).padStart(2, '0')}
                      </span>
                    </div>

                    {/* Content overlay */}
                    <div className="absolute bottom-0 left-0 right-0 p-3.5">
                      <p className="text-body-sm font-semibold text-white line-clamp-1 mb-1">
                        {episode.name || `Episode ${episode.episodeNumber}`}
                      </p>
                      <div className="flex items-center gap-2 text-body-2xs text-white/50">
                        {episode.runtime ? (
                          <span className="inline-flex items-center gap-1">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <circle cx="12" cy="12" r="10" />
                              <polyline points="12 6 12 12 16 14" />
                            </svg>
                            {formatRuntime(episode.runtime)}
                          </span>
                        ) : null}
                        {episode.airDate ? (
                          <span>{formatDate(episode.airDate)}</span>
                        ) : null}
                      </div>

                      {/* Progress bar */}
                      {typeof progress === 'number' && progress > 0 && progress < 1 && (
                        <div className="mt-2.5 h-1 rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-accent to-accent-light"
                            style={{ width: `${Math.min(100, progress * 100)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* ── Inactive glass episode card ── */
                  <div className="relative flex items-stretch gap-3 p-2.5">
                    {/* Thumbnail */}
                    <div className="relative flex-shrink-0 w-[96px] sm:w-[112px] aspect-video rounded-lg overflow-hidden bg-black/40">
                      <img
                        src={thumbUrl ?? getFallbackBackdrop()}
                        alt={episode.name}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => {
                          if (e.currentTarget.src !== getFallbackBackdrop()) {
                            e.currentTarget.src = getFallbackBackdrop();
                          }
                        }}
                      />
                      {/* Episode number chip */}
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-sm border border-white/10 text-white/90 text-body-2xs font-bold tabular-nums">
                        {String(episode.episodeNumber).padStart(2, '0')}
                      </span>
                    </div>

                    {/* Info */}
                    <div className="min-w-0 flex-1 flex flex-col justify-center py-0.5">
                      <p className="text-body-xs font-semibold text-white/90 line-clamp-1 group-hover:text-white transition-colors">
                        {episode.name || `Episode ${episode.episodeNumber}`}
                      </p>
                      <div className="flex items-center gap-2 mt-1 text-body-2xs text-white/40">
                        {episode.runtime ? (
                          <span>{formatRuntime(episode.runtime)}</span>
                        ) : null}
                        {episode.airDate ? (
                          <>
                            <span className="w-0.5 h-0.5 rounded-full bg-white/30" />
                            <span>{formatDate(episode.airDate)}</span>
                          </>
                        ) : null}
                      </div>

                      {/* Watch progress */}
                      {typeof progress === 'number' && progress > 0 && progress < 1 && (
                        <div className="mt-1.5 h-0.5 rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-premium/80"
                            style={{ width: `${Math.min(100, progress * 100)}%` }}
                          />
                        </div>
                      )}
                      {typeof progress === 'number' && progress >= 1 && (
                        <span className="mt-1 inline-flex items-center gap-1 text-body-2xs text-success/90">
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          Watched
                        </span>
                      )}
                    </div>

                    {/* Hover play icon */}
                    <div className="flex-shrink-0 self-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                      <div className="w-8 h-8 rounded-full bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="white" className="ml-0.5">
                          <path d="M8 5v14l11-7z" />
                        </svg>
                      </div>
                    </div>
                  </div>
                )}

                {/* Progress bar inside the active card (always visible, 100% → done) */}
                {isActive && typeof progress === 'number' && progress >= 1 && (
                  <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/10">
                    <div className="h-full bg-emerald-400/80" style={{ width: '100%' }} />
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* ── Style (scoped to component via CSS custom classes) ── */}
      <style>{`
        @keyframes episodePanelOpen {
          from { opacity: 0; transform: translateX(32px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes episodePanelClose {
          from { opacity: 1; transform: translateX(0); }
          to { opacity: 0; transform: translateX(32px); }
        }
        .animate-episode-panel-open {
          animation-name: episodePanelOpen;
        }
        .animate-episode-panel-close {
          animation-name: episodePanelClose;
        }

        /* ── Glassmorphism episode cards ── */
        .episode-card {
          background: rgba(255, 255, 255, 0.055);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
          border: 1px solid rgba(255, 255, 255, 0.09);
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
        }
        .episode-card:hover {
          background: rgba(255, 255, 255, 0.09);
          border-color: rgba(255, 255, 255, 0.18);
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
          transform: translateY(-2px);
        }

        /* ── Active WATCHING card — larger, prominent, still glassmorphic ── */
        .episode-card-active {
          background: rgba(229, 9, 20, 0.12);
          backdrop-filter: blur(22px);
          -webkit-backdrop-filter: blur(22px);
          border: 1.5px solid rgba(229, 9, 20, 0.4);
          box-shadow: 0 0 0 1px rgba(229, 9, 20, 0.1), 0 16px 48px rgba(229, 9, 20, 0.15), 0 8px 24px rgba(0, 0, 0, 0.4);
          transform: scale(1.02);
        }
        .episode-card-active:hover {
          border-color: rgba(229, 9, 20, 0.55);
          box-shadow: 0 0 0 1px rgba(229, 9, 20, 0.15), 0 20px 56px rgba(229, 9, 20, 0.2), 0 12px 32px rgba(0, 0, 0, 0.45);
        }

        /* Slim scrollbar for the episode list */
        .scrollbar-thin::-webkit-scrollbar {
          width: 5px;
        }
        .scrollbar-thin::-webkit-scrollbar-track {
          background: transparent;
        }
        .scrollbar-thin::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.15);
          border-radius: 9999px;
        }
        .scrollbar-thin::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.3);
        }
      `}</style>
    </div>
  );
}