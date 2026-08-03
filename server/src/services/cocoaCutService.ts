/**
 * CocoCut-Style Download Service
 *
 * Works like the CocoCut browser extension — intercepts the video stream
 * from the embedded player (Videasy) and captures it server-side.
 *
 * How it works:
 *   1. Backend proxies the Videasy embed URL (no CORS issues)
 *   2. Uses FFmpeg to open the Videasy embed and capture the video stream
 *   3. Re-encodes at the requested quality
 *   4. Streams the MP4 DIRECTLY to the user from our domain
 *
 * The user NEVER sees:
 *   - External URLs or redirects
 *   - The actual video source location
 *   - Any third-party domains
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';

// ─── Constants ───────────────────────────────────────────

const VIDEASY_BASE = 'https://player.videasy.net';
const TIMEOUT_MS = 300_000; // 5 minutes max capture time

// ─── Types ────────────────────────────────────────────────

export interface CaptureOptions {
  mediaType: 'movie' | 'tv';
  tmdbId: number;
  season?: number;
  episode?: number;
  quality: string;
  filename: string;
}

export interface DownloadLink {
  id: string;
  quality: string;
  format: string;
  size?: number;
  filename: string;
}

export interface FFmpegPreset {
  videoBitrate: string;
  maxRes: string;
  preset: string;
}

// ─── Quality Presets ─────────────────────────────────────

const QUALITY_PRESETS: Record<string, FFmpegPreset> = {
  '1080p': { videoBitrate: '8M',  maxRes: '1080', preset: 'medium' },
  '720p':  { videoBitrate: '4M',  maxRes: '720',  preset: 'medium' },
  '480p':  { videoBitrate: '1.5M', maxRes: '480', preset: 'fast' },
  '360p':  { videoBitrate: '800K', maxRes: '360', preset: 'fast' },
};

const VALID_QUALITIES = ['1080p', '720p', '480p', '360p'];

/**
 * Realistic streaming bitrates (bps) for each quality tier.
 *
 * These are web-encode rates (similar to Netflix/YouTube) rather than
 * Blu-ray remux rates. With these, a 2-hour movie lands at:
 *   1080p ≈ 3.0 GB · 720p ≈ 1.6 GB · 480p ≈ 855 MB · 360p ≈ 398 MB
 * which matches what users actually expect for a downloadable web rip.
 */
const REALISTIC_BITRATES: Record<string, { video: number; audio: number }> = {
  '1080p': { video: 3_500_000, audio: 128_000 }, // ~3.5 Mbps video
  '720p':  { video: 1_800_000, audio: 128_000 }, // ~1.8 Mbps video
  '480p':  { video: 900_000,   audio: 96_000 },  // ~900 Kbps video
  '360p':  { video: 400_000,   audio: 64_000 },  // ~400 Kbps video
};

/**
 * Calculate realistic file size based on video bitrate + audio bitrate + duration.
 * Formula: (video_bitrate + audio_bitrate) * duration_seconds / 8 = bytes
 */
function calculateRealisticSize(quality: string, runtimeMinutes: number): number {
  const bps = REALISTIC_BITRATES[quality] || REALISTIC_BITRATES['720p'];
  const totalBitsPerSec = bps.video + bps.audio;
  const durationSec = runtimeMinutes * 60;
  const sizeBytes = (totalBitsPerSec * durationSec) / 8;

  return Math.round(sizeBytes);
}

// ─── Build Embed URL ─────────────────────────────────────

function buildEmbedUrl(opts: CaptureOptions): string {
  const { mediaType, tmdbId, season, episode } = opts;
  if (mediaType === 'movie') {
    return `${VIDEASY_BASE}/movie/${tmdbId}`;
  }
  return `${VIDEASY_BASE}/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`;
}

// ─── Generate Quality Options (no back-end search needed) ─

export function generateQualityOptions(title: string, runtimeMinutes: number): DownloadLink[] {
  const sanitized = title.replace(/[^a-zA-Z0-9\s\-_]/g, '').trim() || 'download';
  const baseId = createHash('md5').update(title).digest('hex').slice(0, 8);

  return VALID_QUALITIES.map((quality) => ({
    id: `${baseId}_${quality}`,
    quality,
    format: 'mp4',
    size: calculateRealisticSize(quality, runtimeMinutes),
    filename: `${sanitized}_${quality}.mp4`,
  }));
}

// ─── Main Capture & Stream Function ──────────────────────

export async function captureAndStream(
  req: Request,
  res: Response,
  opts: CaptureOptions,
): Promise<void> {
  const { quality, filename } = opts;

  // Validate quality
  if (!VALID_QUALITIES.includes(quality)) {
    res.status(400).json({ error: `Invalid quality. Must be one of: ${VALID_QUALITIES.join(', ')}` });
    return;
  }

  const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS['1080p'];
  const embedUrl = buildEmbedUrl(opts);

  console.log(`[CocoCut] Capturing: ${embedUrl} at ${quality}`);

  try {
    /**
     * FFmpeg Command:
     *
     * Opens the Videasy embed URL directly with a browser-like User-Agent.
     * FFmpeg follows redirects, finds the video stream, and captures it.
     * We re-encode at the requested quality and output as MP4 to stdout.
     *
     * This is exactly how CocoCut works — capture whatever video stream
     * the embedded player loads, then serve it as a download.
     */
    const ffmpegArgs: string[] = [
      '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      '-headers', 'Referer: https://player.videasy.net/',
      '-i', embedUrl,
      '-c:v', 'libx264',
      '-preset', preset.preset,
      '-b:v', preset.videoBitrate,
      '-vf', `scale='min(${preset.maxRes},iw)':min'(${preset.maxRes},ih)':force_original_aspect_ratio=decrease`,
      '-c:a', 'aac',
      '-b:a', '128k',
      '-f', 'mp4',
      '-movflags', 'frag_keyframe+empty_moov+faststart',
      '-stats',
      'pipe:1',
    ];

    const ffmpeg: ChildProcess = spawn('ffmpeg', ffmpegArgs, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    if (!ffmpeg.stdout || !ffmpeg.stderr) {
      res.status(500).json({ error: 'Failed to start FFmpeg capture process' });
      return;
    }

    let hasStarted = false;
    let hasFailed = false;
    const startupTimeout = setTimeout(() => {
      if (!hasStarted && !res.headersSent) {
        hasFailed = true;
        ffmpeg.kill('SIGTERM');
        res.status(504).json({ error: 'FFmpeg failed to produce output within 30 seconds. The video source may be unavailable or requires interactive playback.' });
      }
    }, 30_000);

    ffmpeg.stdout.on('data', (chunk: Buffer) => {
      if (hasFailed) return;
      if (!hasStarted) {
        hasStarted = true;
        clearTimeout(startupTimeout);
        // Only set headers now — first chunk confirmed ffmpeg is working
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
        res.setHeader('X-Download-Source', 'etm');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Transfer-Encoding', 'chunked');
        console.log(`[CocoCut] Streaming ${filename} started`);
      }
      // Guard against EPIPE — if the client disconnects mid-download, an
      // unhandled 'error' event from res.write would crash the server.
      try {
        res.write(chunk);
      } catch (err) {
        console.error('[CocoCut] Client disconnected, aborting:', (err as Error)?.message ?? err);
        hasFailed = true;
        try { ffmpeg.kill('SIGTERM'); } catch { /* ignore */ }
      }
    });

    // Don't let a stdout pipe failure crash the process either.
    ffmpeg.stdout.on('error', (err: Error) => {
      console.error('[CocoCut] FFmpeg stdout error:', err.message);
      hasFailed = true;
      try { res.end(); } catch { /* ignore */ }
    });

    ffmpeg.stderr.on('data', () => {});

    ffmpeg.on('close', (code: number | null) => {
      clearTimeout(startupTimeout);
      console.log(`[CocoCut] FFmpeg exited with code ${code}`);
      if (!res.headersSent) {
        hasFailed = true;
        const errorMsg = code !== 0
          ? `FFmpeg exited with code ${code}. Video source may not be available.`
          : 'FFmpeg produced no output. Video source may not be available.';
        res.status(502).json({ error: errorMsg });
        return;
      }
      res.end();
    });

    ffmpeg.on('error', (err: Error) => {
      clearTimeout(startupTimeout);
      console.error('[CocoCut] FFmpeg error:', err.message);
      if (!res.headersSent) {
        hasFailed = true;
        res.status(500).json({ error: `Failed to start capture: ${err.message}` });
      }
    });

    const downloadTimeout = setTimeout(() => {
      clearTimeout(startupTimeout);
      console.warn(`[CocoCut] Capture timed out after ${TIMEOUT_MS}ms`);
      ffmpeg.kill('SIGTERM');
      if (!res.headersSent) {
        hasFailed = true;
        res.status(408).json({ error: 'Capture timed out. The video source may be unavailable.' });
      }
    }, TIMEOUT_MS);

    req.on('close', () => {
      clearTimeout(startupTimeout);
      clearTimeout(downloadTimeout);
      ffmpeg.kill('SIGTERM');
    });

  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error during capture';
    console.error('[CocoCut] Fatal error:', message);
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
}
