import { useEffect, useRef, useCallback, useState } from 'react';
import Hls from 'hls.js';
import type { StreamProtocol, QualityOption } from '@/features/player/types';

interface UseHLSPlayerParams {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  streamUrl: string;
  protocol: StreamProtocol;
  autoPlay?: boolean;
  /** TMDB original_language (yo, ja, en, …) — never site UI language */
  preferredLanguage?: string;
  onReady?: () => void;
  onError?: (error: string) => void;
  onQualityChange?: (qualities: QualityOption[]) => void;
}

export interface AudioTrackOption {
  index: number;
  name: string;
  lang: string;
}

interface UseHLSPlayerReturn {
  hlsRef: React.MutableRefObject<Hls | null>;
  levels: QualityOption[];
  currentLevel: number;
  setLevel: (levelIndex: number) => void;
  audioTracks: AudioTrackOption[];
  currentAudioTrack: number;
  setAudioTrack: (trackIndex: number) => void;
  destroy: () => void;
}

const HLS_CONFIG: Partial<Hls['config']> = {
  enableWorker: true,
  lowLatencyMode: false,
  backBufferLength: 90,
  maxBufferLength: 120,
  maxBufferSize: 200 * 1000 * 1000,
  maxMaxBufferLength: 180,
  maxBufferHole: 2.5,
  startFragPrefetch: true,
  appendErrorMaxRetry: 999,
  liveSyncDurationCount: 3,
  manifestLoadingMaxRetry: 999,
  manifestLoadingRetryDelay: 1000,
  manifestLoadingTimeOut: 20000,
  levelLoadingMaxRetry: 999,
  levelLoadingRetryDelay: 1000,
  levelLoadingTimeOut: 20000,
  fragLoadingMaxRetry: 999,
  fragLoadingRetryDelay: 500,
  fragLoadingTimeOut: 30000,
  fragLoadingMaxRetryTimeout: 0,
  nudgeMaxRetry: 10,
  nudgeOffset: 0.5,
  abrEwmaDefaultEstimate: 500_000,
  abrEwmaFastVoD: 2,
  abrEwmaSlowVoD: 8,
  abrBandWidthFactor: 0.9,
  abrBandWidthUpFactor: 0.7,
};

const LANG_MAP: Record<string, string> = {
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
  'en-us': 'en',
  'en-gb': 'en',
  fr: 'fr',
  fre: 'fr',
  french: 'fr',
  es: 'es',
  spa: 'es',
  spanish: 'es',
  ja: 'ja',
  jpn: 'ja',
  japanese: 'ja',
  ko: 'ko',
  kor: 'ko',
  korean: 'ko',
  zh: 'zh',
  chinese: 'zh',
  hi: 'hi',
  hindi: 'hi',
  ar: 'ar',
  arabic: 'ar',
  pt: 'pt',
  portuguese: 'pt',
  de: 'de',
  german: 'de',
  it: 'it',
  italian: 'it',
  ru: 'ru',
  russian: 'ru',
  tr: 'tr',
  turkish: 'tr',
  sw: 'sw',
  swahili: 'sw',
};

function normalizeLangClient(codeOrName: string | undefined | null): string {
  if (!codeOrName) return '';
  const key = codeOrName.toLowerCase().trim().replace(/_/g, '-');
  if (Object.prototype.hasOwnProperty.call(LANG_MAP, key)) {
    return LANG_MAP[key] as string;
  }
  const parts = key.split('-');
  const base = parts[0] ?? '';
  if (base && Object.prototype.hasOwnProperty.call(LANG_MAP, base)) {
    return LANG_MAP[base] as string;
  }
  return base || key;
}

function trackMatchesPreferred(
  track: { name?: string; lang?: string },
  preferred: string,
): boolean {
  if (!preferred) return false;
  const lang = normalizeLangClient(track.lang);
  const name = normalizeLangClient(track.name);
  const rawName = (track.name || '').toLowerCase();
  return (
    lang === preferred ||
    name === preferred ||
    rawName.includes(preferred) ||
    (preferred === 'yo' && rawName.includes('yoruba')) ||
    (preferred === 'ig' && rawName.includes('igbo')) ||
    (preferred === 'ha' && rawName.includes('hausa')) ||
    (preferred === 'ja' && rawName.includes('japan')) ||
    (preferred === 'ko' && rawName.includes('korea')) ||
    (preferred === 'fr' && rawName.includes('french')) ||
    (preferred === 'es' && (rawName.includes('spanish') || rawName.includes('castell')))
  );
}

/**
 * Prefer TMDB original language. Never treat English as universal default
 * for non-English titles.
 */
function pickPreferredAudioTrack(
  tracks: Array<{ name?: string; lang?: string }>,
  preferredLanguage?: string,
): number {
  if (tracks.length <= 1) return 0;
  const preferred = normalizeLangClient(preferredLanguage);
  if (!preferred) return 0;

  const exact = tracks.findIndex((t) => trackMatchesPreferred(t, preferred));
  if (exact !== -1) return exact;

  if (preferred !== 'en') {
    const nonEn = tracks.findIndex((t) => {
      const l = normalizeLangClient(t.lang) || normalizeLangClient(t.name);
      return Boolean(l) && l !== 'en';
    });
    if (nonEn !== -1) {
      console.warn(
        `[HLS] No exact match for "${preferred}"; using non-English track "${tracks[nonEn]?.name ?? ''}"`,
      );
      return nonEn;
    }
    console.warn(
      `[HLS] Preferred language "${preferred}" not found in tracks:`,
      tracks.map((t) => `${t.name ?? ''}/${t.lang ?? ''}`),
    );
  }
  return 0;
}

export function useHLSPlayer({
  videoRef,
  streamUrl,
  protocol,
  autoPlay = true,
  preferredLanguage,
  onReady,
  onError,
  onQualityChange,
}: UseHLSPlayerParams): UseHLSPlayerReturn {
  const hlsRef = useRef<Hls | null>(null);
  const [levels, setLevels] = useState<QualityOption[]>([]);
  const [currentLevel, setCurrentLevel] = useState(-1);
  const [audioTracks, setAudioTracks] = useState<AudioTrackOption[]>([]);
  const [currentAudioTrack, setCurrentAudioTrack] = useState(-1);
  const audioTrackLockedRef = useRef(false);

  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);
  const onQualityChangeRef = useRef(onQualityChange);
  onReadyRef.current = onReady;
  onErrorRef.current = onError;
  onQualityChangeRef.current = onQualityChange;

  const destroy = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    audioTrackLockedRef.current = false;
  }, []);

  const setLevel = useCallback((levelIndex: number) => {
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
      setCurrentLevel(levelIndex);
    }
  }, []);

  const setAudioTrack = useCallback((trackIndex: number) => {
    if (hlsRef.current) {
      hlsRef.current.audioTrack = trackIndex;
      setCurrentAudioTrack(trackIndex);
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    audioTrackLockedRef.current = false;

    const resolvedStreamUrl = streamUrl.startsWith('http')
      ? streamUrl
      : new URL(streamUrl, window.location.origin).toString();

    if (protocol !== 'hls') {
      let mp4RetryCount = 0;
      const MAX_MP4_RETRIES = 5;

      const loadDirect = () => {
        video.src = resolvedStreamUrl;
        video.load();
        if (autoPlay) video.play().catch(() => {});
      };

      const handleDirectError = () => {
        if (mp4RetryCount >= MAX_MP4_RETRIES) {
          onErrorRef.current?.('Video failed to load after multiple attempts');
          return;
        }
        mp4RetryCount += 1;
        window.setTimeout(loadDirect, 1000 * mp4RetryCount);
      };

      video.addEventListener('error', handleDirectError);
      loadDirect();
      onReadyRef.current?.();

      return () => {
        video.removeEventListener('error', handleDirectError);
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = resolvedStreamUrl;
      if (autoPlay) {
        video.load();
        video.play().catch(() => {});
      }
      onReadyRef.current?.();
      return;
    }

    if (!Hls.isSupported()) {
      onErrorRef.current?.('HLS playback is not supported on this browser');
      return;
    }

    const hls = new Hls(HLS_CONFIG);
    hlsRef.current = hls;

    let networkRecoveryCount = 0;
    let fatalReloadCount = 0;

    hls.on(Hls.Events.MEDIA_ATTACHED, () => {
      hls.loadSource(resolvedStreamUrl);
      if (autoPlay) {
        video.play().catch(() => {});
      }
    });

    hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_event, data) => {
      const tracks: AudioTrackOption[] = (data.audioTracks || []).map((t, idx) => ({
        index: idx,
        name: t.name || `Track ${idx + 1}`,
        lang: t.lang || '',
      }));
      setAudioTracks(tracks);

      if (!audioTrackLockedRef.current && tracks.length > 0) {
        audioTrackLockedRef.current = true;
        const preferredIndex = pickPreferredAudioTrack(tracks, preferredLanguage);
        const selected = tracks[preferredIndex];
        console.log(
          `[HLS] TMDB preferred=${preferredLanguage || 'n/a'} tracks=${tracks
            .map((t) => `${t.name}/${t.lang}`)
            .join(', ')} → selected "${selected?.name ?? ''}"`,
        );
        hls.audioTrack = preferredIndex;
        setCurrentAudioTrack(preferredIndex);
      }
    });

    hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_event, data) => {
      setCurrentAudioTrack(data.id);
    });

    hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
      const qualityLevels = data.levels.map((level, idx) => ({
        value: String(idx),
        label: level.height ? `${level.height}p` : `Quality ${idx}`,
        height: level.height || 0,
      }));
      setLevels(qualityLevels);
      onQualityChangeRef.current?.(qualityLevels);

      if (autoPlay) {
        video.play().catch(() => {});
      }
      onReadyRef.current?.();
    });

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal) return;

      switch (data.type) {
        case Hls.ErrorTypes.NETWORK_ERROR:
          networkRecoveryCount += 1;
          if (hls.currentLevel > 0) {
            hls.currentLevel = Math.max(hls.currentLevel - 1, 0);
          }
          window.setTimeout(() => {
            if (hlsRef.current !== hls) return;
            try {
              hls.recoverMediaError();
              hls.startLoad();
              video.play().catch(() => {});
            } catch {
              /* ignore */
            }
          }, Math.min(500 * networkRecoveryCount, 5000));
          break;

        case Hls.ErrorTypes.MEDIA_ERROR:
          try {
            hls.recoverMediaError();
            hls.startLoad();
          } catch {
            /* ignore */
          }
          break;

        default:
          fatalReloadCount += 1;
          if (fatalReloadCount > 5) {
            onErrorRef.current?.(`Playback failed: ${data.details || data.type}`);
            destroy();
            return;
          }
          window.setTimeout(() => {
            if (hlsRef.current !== hls) return;
            hls.loadSource(resolvedStreamUrl);
            hls.startLoad();
            video.play().catch(() => {});
          }, 1500);
          break;
      }
    });

    hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
      setCurrentLevel(data.level);
    });

    hls.on(Hls.Events.FRAG_BUFFERED, () => {
      networkRecoveryCount = 0;
    });

    const handleStalled = () => {
      if (video.paused || hlsRef.current !== hls) return;
      hls.startLoad();
      window.setTimeout(() => {
        if (hlsRef.current !== hls || video.paused) return;
        video.play().catch(() => {});
      }, 500);
    };

    video.addEventListener('stalled', handleStalled);
    video.addEventListener('abort', handleStalled);
    hls.attachMedia(video);

    return () => {
      video.removeEventListener('stalled', handleStalled);
      video.removeEventListener('abort', handleStalled);
      destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamUrl, protocol, autoPlay, preferredLanguage, destroy]);

  return {
    hlsRef,
    levels,
    currentLevel,
    setLevel,
    audioTracks,
    currentAudioTrack,
    setAudioTrack,
    destroy,
  };
}