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

/**
 * Network-resilient hls.js configuration.
 *
 * The defaults are tuned for smooth streaming on fast, stable networks.
 * Here we deliberately:
 *   - Buffer a LOT more (up to ~150MB / 90s) so short network drops
 *     don't interrupt playback — the player just keeps playing from buffer.
 *   - Increase retry counts/delays on every request type so hls.js never
 *     gives up after one transient blip.
 *   - Keep ABR (adaptive bitrate) enabled with a conservative default so
 *     when bandwidth drops, hls.js downshifts quality instead of stalling.
 */
const HLS_CONFIG: Partial<Hls["config"]> = {
  enableWorker: true,
  lowLatencyMode: false,
  backBufferLength: 60,
  maxBufferLength: 90,
  maxBufferSize: 150 * 1000 * 1000, // 150MB
  maxMaxBufferLength: 120,
  // Retry every request aggressively — flaky networks get many chances.
  manifestLoadingMaxRetry: 999,
  manifestLoadingRetryDelay: 1000,
  manifestLoadingTimeOut: 20000,
  levelLoadingMaxRetry: 999,
  levelLoadingRetryDelay: 1000,
  levelLoadingTimeOut: 20000,
  fragLoadingMaxRetry: 999,
  fragLoadingRetryDelay: 500,
  fragLoadingTimeOut: 30000,
  fragLoadingMaxRetryTimeout: 0, // never give up on retrying fragments
  // If playback stalls, nudge a few times before declaring a problem.
  nudgeMaxRetry: 10,
  nudgeOffset: 0.5,
  // ABR — start at a conservative estimate and adapt fast so the
  // player downshifts early when bandwidth drops. (VoD fast/slow decay.)
  abrEwmaDefaultEstimate: 500_000,
  abrEwmaFastVoD: 2,
  abrEwmaSlowVoD: 8,
  abrBandWidthFactor: 0.9,
  abrBandWidthUpFactor: 0.7,
};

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

    // For non-HLS (direct MP4), just set the src with automatic retry on error
    if (protocol !== 'hls') {
      let mp4RetryCount = 0;
      const MAX_MP4_RETRIES = 5;

      const loadDirect = () => {
        video.src = resolvedStreamUrl;
        video.load();
        if (autoPlay) {
          video.play().catch(() => {});
        }
      };

      const handleDirectError = () => {
        if (mp4RetryCount >= MAX_MP4_RETRIES) {
          onError?.('Video failed to load after multiple attempts');
          return;
        }
        mp4RetryCount += 1;
        console.warn(`[Player] Direct video error, retrying (${mp4RetryCount})...`);
        window.setTimeout(loadDirect, 1000 * mp4RetryCount);
      };

      video.addEventListener('error', handleDirectError);
      loadDirect();
      onReady?.();

      return () => {
        video.removeEventListener('error', handleDirectError);
      };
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

    const hls = new Hls(HLS_CONFIG);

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

    // ─── Network-resilient error recovery ───────────────
    //
    // The player NEVER gives up on transient network errors. Whenever a
    // fatal NETWORK_ERROR fires we simply restart the load after a short
    // back-off. hls.js continues from buffered content, so if the user has
    // 30-90s buffered the video never even blinks during short drops.
    let networkRecoveryCount = 0;
    let fatalReloadCount = 0;

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal) return;

      console.error('[HLS] Error:', data.type, data.details);

      switch (data.type) {
        case Hls.ErrorTypes.NETWORK_ERROR:
          networkRecoveryCount += 1;
          // Back off slowly (0.5s → 5s max) so we don't hammer the CDN,
          // then restart loading. This can repeat forever — the video will
          // resume as soon as the network comes back.
          console.warn(`[HLS] Network error (attempt ${networkRecoveryCount}), restarting load...`);
          window.setTimeout(() => {
            if (hlsRef.current !== hls) return;
            hls.startLoad();
          }, Math.min(500 * networkRecoveryCount, 5000));
          break;

        case Hls.ErrorTypes.MEDIA_ERROR:
          console.warn('[HLS] Media error, trying to recover...');
          hls.recoverMediaError();
          break;

        default:
          // Non-recoverable error (e.g. manifest parse) — reload the entire
          // stream from scratch a few times before giving up.
          fatalReloadCount += 1;
          if (fatalReloadCount > 5) {
            console.error('[HLS] Giving up after repeated fatal errors');
            onError?.(`Playback failed: ${data.details || data.type}`);
            destroy();
            return;
          }
          console.warn(`[HLS] Fatal error (attempt ${fatalReloadCount}), reloading source...`);
          window.setTimeout(() => {
            if (hlsRef.current !== hls) return;
            hls.loadSource(resolvedStreamUrl);
            hls.startLoad();
          }, 1500);
          break;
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