import { useState, useCallback, useRef, useEffect } from 'react';
import type {
  PlayerState,
  PlayerStatus,
  QualityOption,
  SubtitleTrack,
} from '@/features/player/types';

interface UsePlayerStateParams {
  initialVolume?: number;
  initialPlaybackRate?: number;
  subtitleTracks?: SubtitleTrack[];
}

interface UsePlayerStateReturn extends PlayerState {
  playerRef: React.RefObject<HTMLVideoElement | null>;
  setStatus: (status: PlayerStatus) => void;
  togglePlay: () => void;
  toggleMute: () => void;
  toggleFullscreen: () => void;
  togglePiP: () => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setVolume: (volume: number) => void;
  setPlaybackRate: (rate: number) => void;
  setBuffered: (buffered: number) => void;
  setAvailableQualities: (qualities: QualityOption[]) => void;
  setCurrentQuality: (quality: string | 'auto') => void;
  setActiveSubtitle: (trackId: string | null) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

const INITIAL_STATE: PlayerState = {
  status: 'loading',
  isPlaying: false,
  isMuted: false,
  isFullscreen: false,
  isPiP: false,
  currentTime: 0,
  duration: 0,
  volume: 1,
  playbackRate: 1,
  buffered: 0,
  availableQualities: [],
  currentQuality: 'auto',
  subtitleTracks: [],
  activeSubtitle: null,
  error: null,
};

/**
 * Manages video player state including playback, volume,
 * quality selection, subtitles, and fullscreen.
 */
export function usePlayerState({
  initialVolume = 1,
  initialPlaybackRate = 1,
  subtitleTracks = [],
}: UsePlayerStateParams = {}): UsePlayerStateReturn {
  const [state, setState] = useState<PlayerState>({
    ...INITIAL_STATE,
    volume: initialVolume,
    playbackRate: initialPlaybackRate,
    subtitleTracks,
  });

  const playerRef = useRef<HTMLVideoElement | null>(null);

  const setStatus = useCallback((status: PlayerStatus) => {
    setState((prev) => ({ ...prev, status, error: status === 'error' ? prev.error : null }));
  }, []);

  const togglePlay = useCallback(() => {
    if (!playerRef.current) return;
    const video = playerRef.current;

    if (state.isPlaying) {
      video.pause();
      return;
    }

    video.play().catch(() => {
      video.muted = true;
      setState((prev) => ({ ...prev, isMuted: true }));
      video.play().catch(() => {
        setState((prev) => ({ ...prev, status: 'loading' }));
      });
    });
  }, [state.isPlaying]);

  const toggleMute = useCallback(() => {
    if (!playerRef.current) return;
    const nextMuted = !playerRef.current.muted;
    playerRef.current.muted = nextMuted;
    setState((prev) => ({ ...prev, isMuted: nextMuted }));
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = playerRef.current?.parentElement?.parentElement || playerRef.current?.parentElement;
    if (!el) return;

    if (!document.fullscreenElement) {
      try {
        await el.requestFullscreen();
        setState((prev) => ({ ...prev, isFullscreen: true }));
      } catch {
        // Fullscreen not supported
      }
    } else {
      try {
        await document.exitFullscreen();
        setState((prev) => ({ ...prev, isFullscreen: false }));
      } catch {
        // ignore
      }
    }
  }, []);

  const togglePiP = useCallback(async () => {
    if (!playerRef.current) return;

    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        setState((prev) => ({ ...prev, isPiP: false }));
      } else if (playerRef.current) {
        await playerRef.current.requestPictureInPicture();
        setState((prev) => ({ ...prev, isPiP: true }));
      }
    } catch {
      // PiP not supported
    }
  }, []);

  const setCurrentTime = useCallback((time: number) => {
    setState((prev) => ({ ...prev, currentTime: time }));
  }, []);

  const setDuration = useCallback((duration: number) => {
    setState((prev) => ({ ...prev, duration }));
  }, []);

  const setVolume = useCallback((volume: number) => {
    if (!playerRef.current) return;
    const clamped = Math.max(0, Math.min(1, volume));
    playerRef.current.volume = clamped;
    setState((prev) => ({ ...prev, volume: clamped, isMuted: clamped === 0 }));
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    if (!playerRef.current) return;
    playerRef.current.playbackRate = rate;
    setState((prev) => ({ ...prev, playbackRate: rate }));
  }, []);

  const setBuffered = useCallback((buffered: number) => {
    setState((prev) => ({ ...prev, buffered }));
  }, []);

  const setAvailableQualities = useCallback((qualities: QualityOption[]) => {
    setState((prev) => ({ ...prev, availableQualities: qualities }));
  }, []);

  const setCurrentQuality = useCallback((quality: string | 'auto') => {
    setState((prev) => ({ ...prev, currentQuality: quality }));
  }, []);

  const setActiveSubtitle = useCallback((trackId: string | null) => {
    setState((prev) => ({ ...prev, activeSubtitle: trackId }));
  }, []);

  const setError = useCallback((error: string | null) => {
    setState((prev) => ({ ...prev, error, status: error ? 'error' : prev.status }));
  }, []);

  const reset = useCallback(() => {
    setState({ ...INITIAL_STATE, volume: initialVolume, playbackRate: initialPlaybackRate, subtitleTracks });
  }, [initialVolume, initialPlaybackRate, subtitleTracks]);

  // Listen for fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      setState((prev) => ({
        ...prev,
        isFullscreen: !!document.fullscreenElement,
      }));
    };

    const handlePiPChange = () => {
      setState((prev) => ({
        ...prev,
        isPiP: !!document.pictureInPictureElement,
      }));
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('enterpictureinpicture', handlePiPChange);
    document.addEventListener('leavepictureinpicture', handlePiPChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('enterpictureinpicture', handlePiPChange);
      document.removeEventListener('leavepictureinpicture', handlePiPChange);
    };
  }, []);

  return {
    ...state,
    playerRef,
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
    setActiveSubtitle,
    setError,
    reset,
  };
}