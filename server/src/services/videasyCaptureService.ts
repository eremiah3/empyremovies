/**
 * Videasy Capture Service
 *
 * Captures video streams from Videasy's embed player using FFmpeg
 * and serves them through our custom VideoPlayer.
 *
 * How it works (like CocoCut browser extension):
 *   1. Build the Videasy embed URL (e.g. https://player.videasy.net/movie/550)
 *   2. FFmpeg opens the embed URL, finds the video stream, captures it
 *   3. Re-encodes at requested quality and streams as MP4 via our server
 *   4. Our custom VideoPlayer loads the stream and plays it
 *
 * The user sees our VideoPlayer with all controls — the video comes from
 * Videasy's servers behind the scenes, captured in real-time.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import type { Request, Response } from 'express';

// ─── Constants ───────────────────────────────────────────

const VIDEASY_BASE = 'https://player.videasy.net';
const STREAM_TIMEOUT_MS = 600_000; // 10 minutes max capture time

// ─── Types ────────────────────────────────────────────────

export type MediaType = 'movie' | 'tv';

export interface StreamSource {
  url: string;
  protocol: 'hls' | 'mp4';
  quality: string;
  label: string;
}

export interface StreamResult {
  status: 'found' | 'error';
  sources: StreamSource[];
  bestSource?: StreamSource;
  title?: string;
  error?: string;
}

// ─── Quality Presets ─────────────────────────────────────

const QUALITY_PRESETS: Record<string, { videoBitrate: string; maxRes: string; preset: string }> = {
  '1080p': { videoBitrate: '8M',  maxRes: '1080', preset: 'ultrafast' },
  '720p':  { videoBitrate: '4M',  maxRes: '720',  preset: 'ultrafast' },
  '480p':  { videoBitrate: '1.5M', maxRes: '480', preset: 'ultrafast' },
  '360p':  { videoBitrate: '800K', maxRes: '360', preset: 'ultrafast' },
};

const VALID_QUALITIES = ['1080p', '720p', '480p', '360p'];
const DEFAULT_QUALITY = '720p';

// ─── Build Videasy Embed URL ─────────────────────────────

function buildVideasyEmbedUrl(mediaType: MediaType, tmdbId: number, season?: number, episode?: number): string {
  if (mediaType === 'movie') {
    return `${VIDEASY_BASE}/movie/${tmdbId}`;
  }
  return `${VIDEASY_BASE}/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`;
}

// ─── Check if FFmpeg is available ────────────────────────

async function checkFFmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version'], { windowsHide: true });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

// ─── FFmpeg: Probe the Videasy URL ───────────────────────

async function probeVideasyUrl(embedUrl: string): Promise<{ hasVideo: boolean; duration?: number; error?: string }> {
  return new Promise((resolve) => {
    const args = [
      '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      '-headers', 'Referer: https://player.videasy.net/',
      '-i', embedUrl,
      '-t', '5', // Probe for 5 seconds max
      '-f', 'null',
      '-',
    ];

    const proc = spawn('ffmpeg', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';

    proc.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ hasVideo: true });
      } else {
        const errMsg = stderr.includes('Input/output error') ? 'Video source unreachable'
          : stderr.includes('403') ? 'Access denied'
          : stderr.includes('404') ? 'Content not found'
          : `FFmpeg exited with code ${code}`;
        resolve({ hasVideo: false, error: errMsg });
      }
    });
    proc.on('error', () => resolve({ hasVideo: false, error: 'FFmpeg launch failed' }));
  });
}

// ─── FFmpeg Stream Capture ───────────────────────────────

export function startVideasyStream(req: Request, res: Response, embedUrl: string, quality: string): void {
  const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS[DEFAULT_QUALITY];

  console.log(`[VideasyStream] Starting FFmpeg capture: ${embedUrl} at ${quality}`);

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Transfer-Encoding', 'chunked');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('X-Stream-Source', 'videasy');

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
    '-movflags', 'frag_keyframe+empty_moov+fmp4',
    '-fflags', 'nobuffer',
    '-flags', 'low_delay',
    '-analyzeduration', '5M',
    '-probesize', '5M',
    'pipe:1',
  ];

  const ffmpeg: ChildProcess = spawn('ffmpeg', ffmpegArgs, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (!ffmpeg.stdout || !ffmpeg.stderr) {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to start FFmpeg capture' });
    }
    return;
  }

  let hasStarted = false;

  ffmpeg.stdout.on('data', (chunk: Buffer) => {
    if (!hasStarted) {
      hasStarted = true;
      console.log('[VideasyStream] Streaming started');
    }
    // Guard against EPIPE — if the client disconnects mid-stream, an
    // unhandled 'error' event from res.write would crash the server.
    try {
      res.write(chunk);
    } catch (err) {
      console.error('[VideasyStream] Client disconnected, aborting:', (err as Error)?.message ?? err);
      try { ffmpeg.kill('SIGTERM'); } catch { /* ignore */ }
    }
  });

  // Don't let a stdout pipe failure crash the process either.
  ffmpeg.stdout.on('error', (err: Error) => {
    console.error('[VideasyStream] FFmpeg stdout error:', err.message);
    try { res.end(); } catch { /* ignore */ }
  });

  ffmpeg.stderr.on('data', () => {}); // Suppress FFmpeg logs

  ffmpeg.on('close', (code: number | null) => {
    console.log(`[VideasyStream] FFmpeg exited with code ${code}`);
    if (!res.headersSent && code !== 0) {
      res.status(502).json({ error: `Capture failed with code ${code}` });
      return;
    }
    try { res.end(); } catch { /* ignore */ }
  });

  ffmpeg.on('error', (err: Error) => {
    console.error('[VideasyStream] FFmpeg error:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: `FFmpeg error: ${err.message}` });
    }
  });

  const timeout = setTimeout(() => {
    console.warn('[VideasyStream] Timeout reached');
    ffmpeg.kill('SIGTERM');
    if (!res.headersSent) {
      res.status(504).json({ error: 'Stream timed out' });
    }
  }, STREAM_TIMEOUT_MS);

  req.on('close', () => {
    clearTimeout(timeout);
    ffmpeg.kill('SIGTERM');
  });
}

// ─── Get Stream Info (for discovery) ──────────────────────

export async function getVideasyMovieStream(tmdbId: number): Promise<StreamResult> {
  const embedUrl = buildVideasyEmbedUrl('movie', tmdbId);

  const ffmpegAvailable = await checkFFmpegAvailable();
  if (!ffmpegAvailable) {
    return { status: 'error', sources: [], error: 'FFmpeg is not installed on the server' };
  }

  // Quick probe to verify the source is reachable
  const probe = await probeVideasyUrl(embedUrl);
  if (!probe.hasVideo) {
    return {
      status: 'error',
      sources: [],
      error: probe.error || 'Could not access Videasy source for this content',
    };
  }

  const sources: StreamSource[] = VALID_QUALITIES.map((q) => ({
    url: `/api/stream/capture/videasy/movie/${tmdbId}?quality=${q}`,
    protocol: 'mp4' as const,
    quality: q,
    label: q,
  }));

  return {
    status: 'found',
    sources,
    bestSource: sources[1] || sources[0], // 720p default
  };
}

export async function getVideasyTVStream(tmdbId: number, season: number, episode: number): Promise<StreamResult> {
  const embedUrl = buildVideasyEmbedUrl('tv', tmdbId, season, episode);

  const ffmpegAvailable = await checkFFmpegAvailable();
  if (!ffmpegAvailable) {
    return { status: 'error', sources: [], error: 'FFmpeg is not installed on the server' };
  }

  const probe = await probeVideasyUrl(embedUrl);
  if (!probe.hasVideo) {
    return {
      status: 'error',
      sources: [],
      error: probe.error || 'Could not access Videasy source for this TV content',
    };
  }

  const sources: StreamSource[] = VALID_QUALITIES.map((q) => ({
    url: `/api/stream/capture/videasy/tv/${tmdbId}/${season}/${episode}?quality=${q}`,
    protocol: 'mp4' as const,
    quality: q,
    label: q,
  }));

  return {
    status: 'found',
    sources,
    bestSource: sources[1] || sources[0],
  };
}

/**
 * Format response for the API.
 */
export function formatVideasyResponse(result: StreamResult) {
  if (result.status !== 'found') {
    return { status: 'error', error: result.error || 'No streaming sources available', sources: [] };
  }
  return {
    status: 'success',
    source: 'videasy_capture',
    sources: result.sources.map((s) => ({
      url: s.url,
      protocol: s.protocol,
      quality: s.quality,
      label: s.label,
    })),
    bestSource: result.bestSource
      ? { url: result.bestSource.url, protocol: result.bestSource.protocol, quality: result.bestSource.quality }
      : undefined,
  };
}
