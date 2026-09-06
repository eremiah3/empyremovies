import { useRef, useEffect, useCallback, useState } from 'react';
import { useHLSPlayer } from '@/features/player/hooks/useHLSPlayer';
import { useDASHPlayer } from '@/features/player/hooks/useDASHPlayer';
import { usePlayerState } from '@/features/player/hooks/usePlayerState';
import { PlayerControls } from '@/features/player/components/PlayerControls';
import { PlayerSkeleton } from '@/features/player/components/PlayerSkeleton';
import type { VideoPlayerProps } from '@/features/player/types';

export function VideoPlayer({
  streamUrl,
  streamProtocol,
  title,
  posterUrl,
  autoPlay = true,
  startTime,
  subtitleTracks = [],
  preferredLanguage,
  seriesSeasons,
  seriesEpisodes,
  season,
  episode,
  onEpisodeSelect,
  episodeProgress,
  onProgress,
  onEnded,
  onError,
  className = '',
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hasLoadedMedia, setHasLoadedMedia] = useState(false);
  const hasLoadedMediaRef = useRef(false);

  const markMediaLoaded = useCallback(() => {
    hasLoadedMediaRef.current = true;
    setHasLoadedMedia(true);
  }, []);

  const {
    playerRef,
    status,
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
    setStatus,
    togglePlay,
    toggleMute,
    toggleFullscreen,
    togglePiP,
    setCurrentTime,
    setDuration,
    setVolume,
    setPlaybackRate,
    setBuffered,
    setAvailableQualities,
    setCurrentQuality,
    activeSubtitle,
    setActiveSubtitle,
    setError,
  } = usePlayerState({
    initialVolume: 1,
    initialPlaybackRate: 1,
    subtitleTracks,
  });

  const handleHLSReady = useCallback(() => {
    markMediaLoaded();
    setStatus('ready');
  }, [markMediaLoaded, setStatus]);

  const handleHLSError = useCallback(
    (error: string) => {
      setError(error);
      onError?.(error);
    },
    [setError, onError],
  );

  const handleQualityChange = useCallback(
    (qualities: Array<{ value: string; label: string; height: number }>) => {
      setAvailableQualities(qualities);
    },
    [setAvailableQualities],
  );

  const {
    setLevel: setHLSLevel,
    audioTracks,
    currentAudioTrack,
    setAudioTrack,
  } = useHLSPlayer({
    videoRef: videoRef as React.RefObject<HTMLVideoElement | null>,
    streamUrl,
    protocol: streamProtocol,
    autoPlay,
    preferredLanguage,
    onReady: handleHLSReady,
    onError: handleHLSError,
    onQualityChange: handleQualityChange,
  });

  const { setLevel: setDASHLevel } = useDASHPlayer({
    videoRef: videoRef as React.RefObject<HTMLVideoElement | null>,
    streamUrl,
    protocol: streamProtocol,
    autoPlay,
    onReady: handleHLSReady,
    onError: handleHLSError,
    onQualityChange: handleQualityChange,
  });

  const setLevel = streamProtocol === 'dash' ? setDASHLevel : setHLSLevel;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const tracks = video.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (!track) continue;
      const trackId = track.id || `sub-${i}`;
      track.mode = activeSubtitle !== null && trackId === activeSubtitle ? 'showing' : 'disabled';
    }
  }, [activeSubtitle, subtitleTracks]);

  const handleQualityChangeFromUI = useCallback(
    (quality: string | 'auto') => {
      if (quality === 'auto') {
        setLevel(-1);
        setCurrentQuality('auto');
      } else {
        setLevel(parseInt(quality, 10));
        setCurrentQuality(quality);
      }
    },
    [setLevel, setCurrentQuality],
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleTimeUpdate = () => {
      setCurrentTime(video.currentTime);
      onProgress?.(video.currentTime, video.duration || 0);
    };

    const handleDurationChange = () => {
      setDuration(video.duration || 0);
    };

    const handleProgress = () => {
      if (video.buffered.length > 0) {
        setBuffered(video.buffered.end(video.buffered.length - 1));
      }
    };

    const handlePlay = () => {
      hasLoadedMediaRef.current = true;
      setHasLoadedMedia(true);
      setStatus('playing');
    };

    const handlePause = () => {
      setStatus('paused');
    };

    const handleEnded = () => {
      setStatus('ended');
      onEnded?.();
    };

    const handleWaiting = () => {
      if (!hasLoadedMediaRef.current) {
        setStatus('loading');
      }
    };

    const handlePlaying = () => {
      setStatus('playing');
    };

    const handleLoadedMetadata = () => {
      hasLoadedMediaRef.current = true;
      setHasLoadedMedia(true);
      setStatus('ready');
    };

    const handleCanPlay = () => {
      hasLoadedMediaRef.current = true;
      setHasLoadedMedia(true);
      if (!video.paused) {
        setStatus('playing');
      }
    };

    const handleError_ = () => {
      const errorMessage = video.error
        ? `Video error: ${video.error.message} (code: ${video.error.code})`
        : 'Unknown video error';
      setError(errorMessage);
      onError?.(errorMessage);
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('durationchange', handleDurationChange);
    video.addEventListener('progress', handleProgress);
    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('canplaythrough', handleCanPlay);
    video.addEventListener('error', handleError_);

    if (startTime && startTime > 0) {
      video.currentTime = startTime;
    }

    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('durationchange', handleDurationChange);
      video.removeEventListener('progress', handleProgress);
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('canplaythrough', handleCanPlay);
      video.removeEventListener('error', handleError_);
    };
  }, [setStatus, setCurrentTime, setDuration, setBuffered, setError, onProgress, onEnded, onError, startTime]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!container.contains(e.target as Node)) return;

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          togglePlay();
          break;
        case 'KeyF':
          e.preventDefault();
          toggleFullscreen();
          break;
        case 'KeyM':
          e.preventDefault();
          toggleMute();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          if (videoRef.current) {
            videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
          }
          break;
        case 'ArrowRight':
          e.preventDefault();
          if (videoRef.current) {
            videoRef.current.currentTime = Math.min(
              videoRef.current.duration || 0,
              videoRef.current.currentTime + 10,
            );
          }
          break;
        case 'ArrowUp':
          e.preventDefault();
          setVolume(Math.min(1, volume + 0.1));
          break;
        case 'ArrowDown':
          e.preventDefault();
          setVolume(Math.max(0, volume - 0.1));
          break;
      }
    };

    container.addEventListener('keydown', handleKeyDown);
    return () => container.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, toggleFullscreen, toggleMute, setVolume, volume]);

  if (!streamUrl) {
    return <PlayerSkeleton />;
  }

  const showPlayOverlay =
    videoRef.current?.paused && status !== 'loading' && status !== 'error';

  return (
    <div
      ref={containerRef}
      className={`relative aspect-video w-full rounded-glass-xl overflow-hidden bg-black shadow-glass-lg group focus:outline-none ${className}`}
      tabIndex={0}
    >
      {!isPlaying && posterUrl && !hasLoadedMedia && (
        <img
          src={posterUrl}
          alt={title || ''}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      {showPlayOverlay && (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 backdrop-blur-sm cursor-pointer transition-opacity duration-200"
          onClick={togglePlay}
          aria-label="Play video"
        >
          <button
            type="button"
            onClick={togglePlay}
            className="relative flex items-center justify-center w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white/95 shadow-[0_0_40px_rgba(229,9,20,0.5)] transition-all duration-200 hover:scale-110 active:scale-90 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-black"
            aria-label="Play"
          >
            <svg width="32" height="32" viewBox="0 0 24 24" fill="black" className="ml-1">
              <path d="M8 5v14l11-7z" />
            </svg>
          </button>
        </div>
      )}

      <video
        ref={(el) => {
          videoRef.current = el;
          playerRef.current = el;
        }}
        className="w-full h-full object-contain cursor-pointer"
        playsInline
        preload="auto"
        autoPlay={autoPlay}
        muted={isMuted}
        onClick={togglePlay}
        poster={posterUrl}
        aria-label={title || 'Video player'}
      >
        {subtitleTracks.map((track, idx) => (
          <track
            key={track.id}
            id={track.id || `sub-${idx}`}
            src={track.url || ''}
            kind="subtitles"
            srcLang={track.languageCode}
            label={track.language}
          />
        ))}
      </video>

      {status === 'loading' && !hasLoadedMedia && !isPlaying && (
        <div className="absolute inset-0 pointer-events-none">
          <PlayerSkeleton />
        </div>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80">
          <div className="text-center px-6">
            <div className="w-14 h-14 rounded-full bg-red-500/20 flex items-center justify-center mx-auto mb-4">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="text-red-400"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <h3 className="text-display-sm font-semibold text-white mb-2">Playback Error</h3>
            <p className="text-body text-white/60 mb-4">
              Could not load this video. It may not be available from the source.
            </p>
            <button
              type="button"
              onClick={() => {
                if (videoRef.current) {
                  videoRef.current.load();
                  setStatus('loading');
                }
              }}
              className="px-4 py-2 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors text-body-sm font-medium"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      <PlayerControls
        isPlaying={isPlaying}
        isMuted={isMuted}
        isFullscreen={isFullscreen}
        isPiP={isPiP}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        playbackRate={playbackRate}
        buffered={buffered}
        availableQualities={availableQualities}
        currentQuality={currentQuality}
        subtitleTracks={subtitleTracks}
        activeSubtitle={activeSubtitle}
        audioTracks={audioTracks}
        currentAudioTrack={currentAudioTrack}
        onAudioTrackChange={setAudioTrack}
        seriesSeasons={seriesSeasons}
        seriesEpisodes={seriesEpisodes}
        currentSeason={season}
        currentEpisode={episode}
        onEpisodeSelect={onEpisodeSelect}
        episodeProgress={episodeProgress}
        onPlay={() => togglePlay()}
        onPause={() => videoRef.current?.pause()}
        onSeek={(time) => {
          if (videoRef.current) {
            videoRef.current.currentTime = time;
          }
        }}
        onVolumeChange={setVolume}
        onMuteToggle={toggleMute}
        onFullscreenToggle={toggleFullscreen}
        onPiPToggle={togglePiP}
        onPlaybackRateChange={setPlaybackRate}
        onQualityChange={handleQualityChangeFromUI}
        onSubtitleChange={setActiveSubtitle}
      />
    </div>
  );
}