import type { AudioTrackOption } from '@/features/player/hooks/useHLSPlayer';

// ─── Stream Types ──────────────────────────────────────────

export type StreamProtocol = 'hls' | 'dash' | 'mp4' | 'webm' | 'embed';

export interface StreamSource {
  url: string;
  protocol: StreamProtocol;
  quality: string;
  label: string;
  filesize?: number;
}

export interface StreamPlayResponse {
  url: string;
  protocol: StreamProtocol;
  quality: string;
  title?: string;
  thumbnail?: string;
  duration?: number;
  /** Embedded subtitles from the source provider (Videasy decrypted payload) */
  subtitles?: Array<{ file?: string; label?: string; kind?: string }>;
  /** Fallback embed URL if the primary source fails to play (e.g. vidsrc.to) */
  fallbackUrl?: string;
  /** TMDB original_language — drives audio track selection (yo, ja, en, …) */
  originalLanguage?: string | null;
}

export interface StreamDiscoverResponse {
  status: 'success' | 'error';
  title?: string;
  duration?: number;
  thumbnail?: string;
  sources: StreamSource[];
  bestSource?: StreamSource;
  error?: string;
}

export interface SubtitleTrack {
  id: string;
  language: string;
  languageCode: string;
  format: 'srt' | 'vtt' | 'ass';
  url?: string;
  source: 'embedded' | 'opensubtitles' | 'external';
}

export interface SubtitlesResponse {
  status: 'found' | 'not_found';
  tracks: SubtitleTrack[];
  error?: string;
}

// ─── Episode Selector Types ────────────────────────────────

/**
 * Minimal episode metadata used by the in-player episode selector panel.
 */
export interface EpisodeSelectorEpisode {
  id: number;
  name: string;
  overview: string | null;
  stillPath: string | null;
  airDate: string | null;
  episodeNumber: number;
  seasonNumber: number;
  runtime: number | null;
}

/**
 * Season summary used by the episode selector's dropdown.
 */
export interface EpisodeSelectorSeason {
  id: number;
  seasonNumber: number;
  name: string;
  episodeCount: number;
}

// ─── Player State Types ───────────────────────────────────

export type PlayerStatus = 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'error';

export interface PlayerState {
  status: PlayerStatus;
  isPlaying: boolean;
  isMuted: boolean;
  isFullscreen: boolean;
  isPiP: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playbackRate: number;
  buffered: number;
  availableQualities: QualityOption[];
  currentQuality: string | 'auto';
  subtitleTracks: SubtitleTrack[];
  activeSubtitle: string | null;
  error: string | null;
}

export interface QualityOption {
  value: string;
  label: string;
  height: number;
}

// ─── Player Props ─────────────────────────────────────────

export interface VideoPlayerProps {
  streamUrl: string;
  streamProtocol: StreamProtocol;
  title?: string;
  posterUrl?: string;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  autoPlay?: boolean;
  startTime?: number;
  subtitleTracks?: SubtitleTrack[];
  /** TMDB original_language (yo, ja, en, …) — not site UI language */
  preferredLanguage?: string;
  /** TV series seasons for the episode selector (movie = undefined → no Episodes button) */
  seriesSeasons?: EpisodeSelectorSeason[];
  /** Episodes for the currently selected season (TV only) */
  seriesEpisodes?: EpisodeSelectorEpisode[];
  /** Called when the user selects an episode from the panel */
  onEpisodeSelect?: (seasonNumber: number, episodeNumber: number) => void;
  /** Resume progress for a specific episode (seconds) */
  episodeProgress?: Record<string, number>;
  onProgress?: (currentTime: number, duration: number) => void;
  onEnded?: () => void;
  onError?: (error: string) => void;
  className?: string;
}

export interface PlayerControlsProps {
  isPlaying: boolean;
  isMuted: boolean;
  isFullscreen: boolean;
  isPiP: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playbackRate: number;
  buffered: number;
  availableQualities: QualityOption[];
  currentQuality: string | 'auto';
  subtitleTracks: SubtitleTrack[];
  activeSubtitle: string | null;
  /** Audio tracks — only populated when the stream offers more than one */
  audioTracks: AudioTrackOption[];
  currentAudioTrack: number;
  onAudioTrackChange: (trackIndex: number) => void;
  /** TV series episodes (movie = undefined → no Episodes button) */
  seriesSeasons?: EpisodeSelectorSeason[];
  seriesEpisodes?: EpisodeSelectorEpisode[];
  currentSeason?: number;
  currentEpisode?: number;
  onEpisodeSelect?: (seasonNumber: number, episodeNumber: number) => void;
  episodeProgress?: Record<string, number>;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (volume: number) => void;
  onMuteToggle: () => void;
  onFullscreenToggle: () => void;
  onPiPToggle: () => void;
  onPlaybackRateChange: (rate: number) => void;
  onQualityChange: (quality: string | 'auto') => void;
  onSubtitleChange: (trackId: string | null) => void;
}