import { useEffect, useRef, useCallback, useState } from 'react';
import * as dashjs from 'dashjs';
import type { QualityOption, StreamProtocol } from '@/features/player/types';

interface UseDASHPlayerParams {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  streamUrl: string;
  protocol: StreamProtocol;
  autoPlay?: boolean;
  onReady?: () => void;
  onError?: (error: string) => void;
  onQualityChange?: (qualities: QualityOption[]) => void;
}

export interface DashAudioTrackOption {
  index: number;
  name: string;
  lang: string;
}

interface UseDASHPlayerReturn {
  dashRef: React.MutableRefObject<dashjs.MediaPlayerClass | null>;
  levels: QualityOption[];
  currentLevel: number;
  setLevel: (levelIndex: number) => void;
  audioTracks: DashAudioTrackOption[];
  currentAudioTrack: number;
  setAudioTrack: (trackIndex: number) => void;
  destroy: () => void;
}

/**
 * Names/codes that indicate an English audio track. Mirrors the same list
 * in useHLSPlayer.ts — kept in sync deliberately so DASH and HLS sources
 * get identical "avoid the English dub" behavior. See that file for the
 * full rationale: aggregated/scraped sources often mark an English dub
 * track as the manifest's DEFAULT even when a non-English original-language
 * track is also present, which silently overrides the audio a user expects
 * for a Nollywood/Korean/Japanese title.
 */
const ENGLISH_MARKERS = ['english', 'en', 'eng'];

// Loosely typed on purpose: dashjs's own MediaInfo type has `lang?: string |
// null` and a `labels` shape that varies slightly across dashjs versions
// (some ship `{ text, lang }`, others just `string[]`). Rather than fight
// that type across dashjs versions, we accept `unknown` here and read
// defensively — this only ever runs on values we got from
// player.getTracksFor('audio') ourselves.
function looksEnglish(track: { lang?: string | null; labels?: unknown }): boolean {
  const lang = (track.lang || '').toLowerCase().trim();
  const rawLabel = Array.isArray(track.labels)
    ? (typeof track.labels[0] === 'string' ? track.labels[0] : (track.labels[0] as { text?: string } | undefined)?.text)
    : undefined;
  const label = (rawLabel || '').toLowerCase().trim();
  return (
    ENGLISH_MARKERS.includes(lang) ||
    ENGLISH_MARKERS.includes(label) ||
    label.includes('english') ||
    lang.startsWith('en-')
  );
}

/**
 * Pick the audio track index to switch to when a DASH manifest offers more
 * than one. If there's only one, there's nothing to choose. If there are
 * multiple, actively avoid the English one when a non-English alternative
 * exists — same policy as pickPreferredAudioTrack in useHLSPlayer.ts.
 */
function pickPreferredAudioTrackIndex(
  tracks: Array<{ lang?: string | null; labels?: unknown }>,
): number {
  if (tracks.length <= 1) return 0;
  const nonEnglishIndex = tracks.findIndex((t) => !looksEnglish(t));
  return nonEnglishIndex !== -1 ? nonEnglishIndex : 0;
}

/**
 * Network-resilient dash.js configuration.
 *
 * Mirrors the HLS player's resilience: large buffer, aggressive retries,
 * and never giving up on transient network errors. Nollywood and other
 * niche content often only has DASH (.mpd) sources, so this is essential
 * for those titles to play without "Playback Error".
 *
 * IMPORTANT: This hook only initializes dash.js when the stream protocol
 * is 'dash'. For HLS/MP4 streams, useHLSPlayer handles playback. Running
 * dash.js on a non-DASH URL causes a manifestError that triggers the
 * "Playback Error" overlay even though hls.js is playing fine.
 */
export function useDASHPlayer({
  videoRef,
  streamUrl,
  protocol,
  autoPlay = true,
  onReady,
  onError,
  onQualityChange,
}: UseDASHPlayerParams): UseDASHPlayerReturn {
  const dashRef = useRef<dashjs.MediaPlayerClass | null>(null);
  const [levels, setLevels] = useState<QualityOption[]>([]);
  const [currentLevel, setCurrentLevel] = useState(-1); // -1 = auto
  const [audioTracks, setAudioTracks] = useState<DashAudioTrackOption[]>([]);
  const [currentAudioTrack, setCurrentAudioTrack] = useState(-1);
  // Guards against re-applying the preferred-track pick more than once per
  // stream load (mirrors the HLS hook's lock ref).
  const audioTrackLockedRef = useRef(false);

  const destroy = useCallback(() => {
    if (dashRef.current) {
      dashRef.current.reset();
      dashRef.current = null;
    }
    audioTrackLockedRef.current = false;
  }, []);

  const setLevel = useCallback((levelIndex: number) => {
    if (dashRef.current) {
      dashRef.current.setRepresentationForTypeByIndex('video', levelIndex);
      setCurrentLevel(levelIndex);
    }
  }, []);

  const setAudioTrack = useCallback((trackIndex: number) => {
    const player = dashRef.current;
    if (!player) return;
    const tracks = player.getTracksFor('audio');
    if (!tracks || trackIndex < 0 || trackIndex >= tracks.length) return;
    const target = tracks[trackIndex];
    if (target) {
      player.setCurrentTrack(target);
      setCurrentAudioTrack(trackIndex);
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    // Only initialize dash.js for DASH streams. For HLS/MP4/WebM the
    // useHLSPlayer hook handles playback — running dash.js on those URLs
    // would emit a manifestError and falsely trigger the error overlay.
    if (protocol !== 'dash') return;

    audioTrackLockedRef.current = false;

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

      // ─── Audio track discovery + preferred-track lock ─────
      //
      // dash.js exposes every AdaptationSet of type "audio" via
      // getTracksFor('audio'). Some scraped/aggregated DASH manifests
      // (Nollywood titles in particular) mark an English dub track as
      // the default AdaptationSet even when a non-English original-
      // language track also exists — so, same as the HLS hook, we lock
      // onto a non-English track the first time we see the list, unless
      // there's only one track available (nothing to choose).
      const tracks = player.getTracksFor('audio') || [];
      const trackOptions: DashAudioTrackOption[] = tracks.map((t, idx) => {
        const rawLabel = Array.isArray(t.labels)
          ? (typeof t.labels[0] === 'string' ? t.labels[0] : (t.labels[0] as { text?: string } | undefined)?.text)
          : undefined;
        return {
          index: idx,
          name: rawLabel || t.lang || `Track ${idx + 1}`,
          lang: t.lang || '',
        };
      });
      setAudioTracks(trackOptions);

      if (!audioTrackLockedRef.current && tracks.length > 0) {
        audioTrackLockedRef.current = true;
        const preferredIndex = pickPreferredAudioTrackIndex(tracks);
        const preferredTrack = tracks[preferredIndex];
        console.log(
          `[DASH] ${tracks.length} audio track(s) available — locking to "${trackOptions[preferredIndex]?.name}" (index ${preferredIndex})`,
        );
        if (preferredIndex !== 0 && preferredTrack) {
          player.setCurrentTrack(preferredTrack);
        }
        setCurrentAudioTrack(preferredIndex);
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
  }, [streamUrl, protocol]);

  return {
    dashRef,
    levels,
    currentLevel,
    setLevel,
    audioTracks,
    currentAudioTrack,
    setAudioTrack,
    destroy,
  };
}