import { useEffect, useRef, useCallback, useState } from 'react';
import Hls from 'hls.js';
import type { StreamProtocol, QualityOption } from '@/features/player/types';

interface UseHLSPlayerParams {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  streamUrl: string;
  protocol: StreamProtocol;
  autoPlay?: boolean;
  onReady?: () => void;
  onError?: (error: string) => void;
  onQualityChange?: (qualities: QualityOption[]) => void;
}

interface UseHLSPlayerReturn {
  hlsRef: React.MutableRefObject<Hls | null>;
  levels: QualityOption[];
  currentLevel: number;
  setLevel: (levelIndex: number) => void;
  destroy: () => void;
}

export function useHLSPlayer({
  videoRef,
  streamUrl,
  protocol,
  autoPlay = true,
  onReady,
  onError,
  onQualityChange,
}: UseHLSPlayerParams): UseHLSPlayerReturn {
  const hlsRef = useRef<Hls | null>(null);
  const [levels, setLevels] = useState<QualityOption[]>([]);
  const [currentLevel, setCurrentLevel] = useState(-1); // -1 = auto

  const destroy = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const setLevel = useCallback((levelIndex: number) => {
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
      setCurrentLevel(levelIndex);
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    const resolvedStreamUrl = streamUrl.startsWith('http')
      ? streamUrl
      : new URL(streamUrl, window.location.origin).toString();

    // For non-HLS (direct MP4), just set the src
    if (protocol !== 'hls') {
      video.src = resolvedStreamUrl;
      if (autoPlay) {
        video.load();
        video.play().catch(() => {});
      }
      onReady?.();
      return;
    }

    // Check if native HLS support (Safari)
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = resolvedStreamUrl;
      if (autoPlay) {
        video.load();
        video.play().catch(() => {});
      }
      onReady?.();
      return;
    }

    // Use hls.js for HLS streaming
    if (!Hls.isSupported()) {
      onError?.('HLS playback is not supported on this browser');
      return;
    }

    const hls = new Hls({
      enableWorker: true,
      lowLatencyMode: false,
      backBufferLength: 30,
      maxBufferLength: 60,
      maxBufferSize: 60 * 1000 * 1000,
    });

    hlsRef.current = hls;

    hls.on(Hls.Events.MEDIA_ATTACHED, () => {
      console.log('[HLS] Media attached');
      hls.loadSource(resolvedStreamUrl);
      if (autoPlay) {
        video.load();
        video.play().catch(() => {
          console.warn('[HLS] Autoplay blocked or failed on attach:', video.currentSrc);
        });
      }
    });

    hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
      console.log(`[HLS] Manifest parsed: ${data.levels.length} levels`);

      const qualityLevels = data.levels.map((level, idx) => ({
        value: String(idx),
        label: level.height ? `${level.height}p` : `Quality ${idx}`,
        height: level.height || 0,
      }));

      setLevels(qualityLevels);
      onQualityChange?.(qualityLevels);

      if (autoPlay) {
        video.play().catch((error) => {
          console.warn('[HLS] Autoplay blocked or failed:', error);
        });
      }

      onReady?.();
    });

    let hasFallback = false;
    const tryNativeFallback = () => {
      if (hasFallback) return;
      hasFallback = true;
      console.warn('[HLS] Falling back to native playback for manifest URL');
      try {
        video.src = resolvedStreamUrl;
        video.load();
        if (autoPlay) {
          video.muted = true;
          video.play().catch(() => {});
        }
      } catch {
        // Ignore fallback errors and let the UI show the error state.
      }
    };

    hls.on(Hls.Events.ERROR, (_event, data) => {
      console.error('[HLS] Error:', data.type, data.details);

      if (data.fatal) {
        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            console.warn('[HLS] Network error, trying to recover...');
            hls.startLoad();
            break;
          case Hls.ErrorTypes.MEDIA_ERROR:
            console.warn('[HLS] Media error, trying to recover...');
            hls.recoverMediaError();
            break;
          default:
            tryNativeFallback();
            onError?.(`HLS error: ${data.details}`);
            destroy();
            break;
        }
      }
    });

    hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
      setCurrentLevel(data.level);
    });

    hls.attachMedia(video);

    return () => {
      destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamUrl, protocol]);

  return {
    hlsRef,
    levels,
    currentLevel,
    setLevel,
    destroy,
  };
}
