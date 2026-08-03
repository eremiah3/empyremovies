import { useEffect, useRef, useCallback, useState } from 'react';
import * as dashjs from 'dashjs';
import type { QualityOption } from '@/features/player/types';

interface UseDASHPlayerParams {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  streamUrl: string;
  autoPlay?: boolean;
  onReady?: () => void;
  onError?: (error: string) => void;
  onQualityChange?: (qualities: QualityOption[]) => void;
}

interface UseDASHPlayerReturn {
  dashRef: React.MutableRefObject<dashjs.MediaPlayerClass | null>;
  levels: QualityOption[];
  currentLevel: number;
  setLevel: (levelIndex: number) => void;
  destroy: () => void;
}

/**
 * Network-resilient dash.js configuration.
 *
 * Mirrors the HLS player's resilience: large buffer, aggressive retries,
 * and never giving up on transient network errors. Nollywood and other
 * niche content often only has DASH (.mpd) sources, so this is essential
 * for those titles to play without "Playback Error".
 */
export function useDASHPlayer({
  videoRef,
  streamUrl,
  autoPlay = true,
  onReady,
  onError,
  onQualityChange,
}: UseDASHPlayerParams): UseDASHPlayerReturn {
  const dashRef = useRef<dashjs.MediaPlayerClass | null>(null);
  const [levels, setLevels] = useState<QualityOption[]>([]);
  const [currentLevel, setCurrentLevel] = useState(-1); // -1 = auto

  const destroy = useCallback(() => {
    if (dashRef.current) {
      dashRef.current.reset();
      dashRef.current = null;
    }
  }, []);

  const setLevel = useCallback((levelIndex: number) => {
    if (dashRef.current) {
      dashRef.current.setRepresentationForTypeByIndex('video', levelIndex);
      setCurrentLevel(levelIndex);
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    const resolvedStreamUrl = streamUrl.startsWith('http')
      ? streamUrl
      : new URL(streamUrl, window.location.origin).toString();

    // Check native DASH support (rare — most browsers need dash.js)
    if (video.canPlayType('application/dash+xml')) {
      video.src = resolvedStreamUrl;
      if (autoPlay) {
        video.load();
        video.play().catch(() => {});
      }
      onReady?.();
      return;
    }

    if (!dashjs.supportsMediaSource()) {
      onError?.('DASH playback is not supported on this browser');
      return;
    }

    const player = dashjs.MediaPlayer().create();
    dashRef.current = player;

    player.updateSettings({
      streaming: {
        buffer: {
          fastSwitchEnabled: true,
          bufferTimeAtTopQuality: 30,
          bufferTimeAtTopQualityLongForm: 30,
          stallThreshold: 0.5,
        },
        // Aggressive retries — flaky networks get many chances.
        retryAttempts: {
          MPD: 999,
          MediaSegment: 999,
          InitializationSegment: 999,
          XLinkExpansion: 999,
        },
        retryIntervals: {
          MPD: 1000,
          MediaSegment: 500,
          InitializationSegment: 500,
          XLinkExpansion: 1000,
        },
        // ABR — start conservative and adapt fast.
        abr: {
          autoSwitchBitrate: { video: true, audio: true },
          initialBitrate: { video: 500_000, audio: 64_000 },
        },
      },
    });

    player.initialize(video, resolvedStreamUrl, autoPlay);

    player.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
      const representations = player.getRepresentationsByType('video');
      if (representations && representations.length > 0) {
        const qualityLevels = representations.map((rep, idx) => ({
          value: String(idx),
          label: rep.height ? `${rep.height}p` : `Quality ${idx}`,
          height: rep.height || 0,
        }));
        setLevels(qualityLevels);
        onQualityChange?.(qualityLevels);
      }
      onReady?.();
    });

    player.on(dashjs.MediaPlayer.events.ERROR, (error: unknown) => {
      const err = error as { error?: string; message?: string };
      console.error('[DASH] Error:', err?.error ?? err?.message ?? error);
      // dash.js auto-retries fragments; only surface fatal errors.
      if (err?.error === 'manifestError' || err?.error === 'capabilityError') {
        onError?.(`DASH playback failed: ${err?.message ?? err?.error}`);
      }
    });

    return () => {
      destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamUrl]);

  return {
    dashRef,
    levels,
    currentLevel,
    setLevel,
    destroy,
  };
}