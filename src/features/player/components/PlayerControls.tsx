import { useState, useRef, useEffect, useCallback } from 'react';
import { SpeedControl } from './SpeedControl';
import { QualityMenu } from './QualityMenu';
import { SubtitleMenu } from './SubtitleMenu';
import { AudioMenu } from './AudioMenu';
import { EpisodePanel } from './EpisodePanel';
import type { PlayerControlsProps } from '@/features/player/types';

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function PlayerControls({
  isPlaying,
  isMuted,
  isFullscreen,
  isPiP,
  currentTime,
  duration,
  volume,
  playbackRate,
  buffered,
  availableQualities,
  currentQuality,
  subtitleTracks,
  activeSubtitle,
  audioTracks,
  currentAudioTrack,
  onAudioTrackChange,
  seriesSeasons,
  seriesEpisodes,
  currentSeason,
  currentEpisode,
  onEpisodeSelect,
  episodeProgress,
  onPlay,
  onPause,
  onSeek,
  onVolumeChange,
  onMuteToggle,
  onFullscreenToggle,
  onPiPToggle,
  onPlaybackRateChange,
  onQualityChange,
  onSubtitleChange,
}: PlayerControlsProps) {
  const [isVisible, setIsVisible] = useState(true);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const [episodePanelOpen, setEpisodePanelOpen] = useState(false);
  const [panelSeason, setPanelSeason] = useState<number>(currentSeason ?? 1);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const seekBarRef = useRef<HTMLDivElement>(null);

  // Keep panel season in sync when currentSeason changes
  useEffect(() => {
    if (currentSeason !== undefined) setPanelSeason(currentSeason);
  }, [currentSeason]);

  const showControls = useCallback(() => {
    setIsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      if (isPlaying && !episodePanelOpen) setIsVisible(false);
    }, 3000);
  }, [isPlaying, episodePanelOpen]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isPlaying && !episodePanelOpen) {
      hideTimerRef.current = setTimeout(() => setIsVisible(false), 3000);
    } else {
      setIsVisible(true);
    }
  }, [isPlaying, episodePanelOpen]);

  // Close the episode panel when the player unmounts
  useEffect(() => {
    return () => setEpisodePanelOpen(false);
  }, []);

  const handleSeekClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!seekBarRef.current) return;
      const rect = seekBarRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const fraction = Math.max(0, Math.min(1, x / rect.width));
      onSeek(fraction * duration);
    },
    [duration, onSeek],
  );

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferProgress = duration > 0 ? (buffered / duration) * 100 : 0;

  const isTV = seriesSeasons !== undefined && seriesSeasons.length > 0;

  // Filter episodes for the currently selected panel season
  const panelEpisodes = seriesEpisodes?.filter(
    (ep) => ep.seasonNumber === panelSeason,
  ) ?? [];

  const handleSeasonChange = useCallback((seasonNumber: number) => {
    setPanelSeason(seasonNumber);
  }, []);

  const handleEpisodeSelect = useCallback(
    (seasonNumber: number, episodeNumber: number) => {
      setEpisodePanelOpen(false);
      onEpisodeSelect?.(seasonNumber, episodeNumber);
    },
    [onEpisodeSelect],
  );

  return (
    <div
      className={`absolute inset-0 z-10 flex flex-col justify-end transition-opacity duration-300 ${
        isVisible ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      onMouseMove={showControls}
      onMouseEnter={() => setIsVisible(true)}
      style={{ opacity: episodePanelOpen ? 1 : isVisible ? 1 : 0 }}
    >
      {/* Gradient background for controls */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />

      {/* Episode Panel — overlays the player without resizing it */}
      {isTV && (
        <EpisodePanel
          isOpen={episodePanelOpen}
          seasons={seriesSeasons ?? []}
          episodes={panelEpisodes}
          currentSeason={currentSeason ?? 1}
          currentEpisode={currentEpisode ?? 1}
          onClose={() => setEpisodePanelOpen(false)}
          onSeasonChange={handleSeasonChange}
          onEpisodeSelect={handleEpisodeSelect}
          episodeProgress={episodeProgress}
        />
      )}

      {/* Bottom Controls */}
      <div className="relative z-20 px-4 pb-3 space-y-1">
        {/* Seek Bar */}
        <div
          ref={seekBarRef}
          className="relative h-1.5 group cursor-pointer rounded-full bg-white/20 hover:h-2 transition-all duration-200"
          onClick={handleSeekClick}
        >
          {/* Buffer */}
          <div
            className="absolute left-0 top-0 h-full rounded-full bg-white/30"
            style={{ width: `${bufferProgress}%` }}
          />
          {/* Progress */}
          <div
            className="absolute left-0 top-0 h-full rounded-full bg-premium group-hover:bg-premium-light transition-colors"
            style={{ width: `${progress}%` }}
          />
          {/* Thumb */}
          <div
            className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md opacity-0 group-hover:opacity-100 transition-opacity"
            style={{ left: `calc(${progress}% - 7px)` }}
          />
        </div>

        {/* Control Buttons Row */}
        <div className="flex items-center justify-between">
          {/* Left Controls */}
          <div className="flex items-center gap-1">
            {/* Play/Pause */}
            <button
              type="button"
              onClick={isPlaying ? onPause : onPlay}
              className="p-2 rounded-lg hover:bg-white/10 text-white transition-colors"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16" />
                  <rect x="14" y="4" width="4" height="16" />
                </svg>
              ) : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>

            {/* Volume */}
            <div
              className="flex items-center gap-1"
              onMouseEnter={() => setShowVolumeSlider(true)}
              onMouseLeave={() => setShowVolumeSlider(false)}
            >
              <button
                type="button"
                onClick={onMuteToggle}
                className="p-2 rounded-lg hover:bg-white/10 text-white/80 hover:text-white transition-colors"
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                ) : volume < 0.5 ? (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 010 7.07" />
                  </svg>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M19.07 4.93a10 10 0 010 14.14M15.54 8.46a5 5 0 010 7.07" />
                  </svg>
                )}
              </button>

              {/* Volume Slider */}
              <div
                className={`overflow-hidden transition-all duration-200 ${
                  showVolumeSlider ? 'w-20 opacity-100' : 'w-0 opacity-0'
                }`}
              >
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={isMuted ? 0 : volume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  className="w-full h-1 appearance-none bg-white/30 rounded-full cursor-pointer accent-premium
                    [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                    [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md"
                  aria-label="Volume"
                />
              </div>
            </div>

            {/* Time Display */}
            <span className="text-body-xs text-white/70 ml-1 select-none tabular-nums">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1">
            {/* Episodes (TV only) */}
            {isTV && (
              <button
                type="button"
                onClick={() => setEpisodePanelOpen((v) => !v)}
                className={`p-2 rounded-lg hover:bg-white/10 transition-colors text-body-xs font-semibold flex items-center gap-1.5 ${
                  episodePanelOpen
                    ? 'text-premium-light bg-white/10'
                    : 'text-white/80 hover:text-white'
                }`}
                aria-label="Episodes"
                title="Episodes"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <line x1="7" y1="9" x2="7.01" y2="9" />
                  <line x1="7" y1="13" x2="7.01" y2="13" />
                  <line x1="7" y1="17" x2="7.01" y2="17" />
                  <line x1="11" y1="9" x2="17" y2="9" />
                  <line x1="11" y1="13" x2="17" y2="13" />
                  <line x1="11" y1="17" x2="15" y2="17" />
                </svg>
                Episodes
              </button>
            )}

            {/* Subtitles */}
            <SubtitleMenu
              subtitleTracks={subtitleTracks}
              activeSubtitle={activeSubtitle}
              onSubtitleChange={onSubtitleChange}
            />

            {/* Audio track (only shown when a stream has more than one) */}
            <AudioMenu
              audioTracks={audioTracks}
              currentAudioTrack={currentAudioTrack}
              onAudioTrackChange={onAudioTrackChange}
            />

            {/* Quality */}
            <QualityMenu
              currentQuality={currentQuality}
              availableQualities={availableQualities}
              onQualityChange={onQualityChange}
            />

            {/* Speed */}
            <SpeedControl currentRate={playbackRate} onRateChange={onPlaybackRateChange} />

            {/* Picture-in-Picture */}
            <button
              type="button"
              onClick={onPiPToggle}
              className={`p-2 rounded-lg hover:bg-white/10 transition-colors ${
                isPiP ? 'text-premium-light' : 'text-white/80 hover:text-white'
              }`}
              aria-label="Picture in Picture"
              title="Picture in Picture"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <rect x="11" y="9" width="9" height="6" rx="1" />
              </svg>
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              onClick={onFullscreenToggle}
              className="p-2 rounded-lg hover:bg-white/10 text-white/80 hover:text-white transition-colors"
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M8 3v3a2 2 0 01-2 2H3m18 0h-3a2 2 0 01-2-2V3m0 18v-3a2 2 0 012-2h3M3 16h3a2 2 0 012 2v3" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}