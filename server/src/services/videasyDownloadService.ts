/**
 * Videasy Download Service
 *
 * Attempts to capture video from Videasy embed pages for download.
 *
 * ⚠️ LIMITATION: Videasy's player is fully JavaScript-rendered.
 * FFmpeg cannot execute JavaScript, so opening the embed URL directly
 * will fail for most content. The confirmed error code is `3199971767`
 * which means "Invalid data found when processing input" — the HTML page
 * is not a video stream.
 *
 * Our strategy:
 *   1. Show quality options with estimated sizes (so user can choose)
 *   2. Attempt FFmpeg capture — may work for some pages with direct <video>
 *   3. If FFmpeg fails: return the embed URL so the frontend can open it
 *      in a new browser tab where JavaScript executes natively
 *   4. In the browser tab, the user can watch and use browser's Save As
 */

import { spawn, type ChildProcess } from 'node:child_process';
import type { Request, Response } from 'express';

// ─── Constants ───────────────────────────────────────────

const VIDEASY_BASE = 'https://player.videasy.net';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const TIMEOUT_MS = 5 * 60 * 1000;

// ─── Types ────────────────────────────────────────────────

export interface DownloadOption {
  quality: string;
  label: string;
  format: string;
  estimatedSize: number;
  embedUrl: string;
}

export interface DiscoverResult {
  success: boolean;
  options: DownloadOption[];
}

// ─── Quality presets ─────────────────────────────────────

const QUALITIES = ['1080p', '720p', '480p', '360p'] as const;
type Quality = (typeof QUALITIES)[number];

function isQuality(q: string): q is Quality {
  return QUALITIES.includes(q as Quality);
}

function estimateSize(q: Quality, runtimeMin: number): number {
  // Realistic web-encode bitrates (video only — audio adds ~64-128kbps):
  // 1080p ≈ 3.5 Mbps, 720p ≈ 1.8 Mbps, 480p ≈ 900 Kbps, 360p ≈ 400 Kbps.
  // This keeps sizes believable (a 2h movie ≈ 3 GB @ 1080p, not 8 GB).
  const rates: Record<Quality, { video: number; audio: number }> = {
    '1080p': { video: 3_500_000, audio: 128_000 },
    '720p':  { video: 1_800_000, audio: 128_000 },
    '480p':  { video: 900_000,   audio: 96_000 },
    '360p':  { video: 400_000,   audio: 64_000 },
  };
  const bps = rates[q];
  return Math.round(((bps.video + bps.audio) * runtimeMin * 60) / 8);
}

function buildEmbedUrl(mediaType: 'movie' | 'tv', tmdbId: number, season?: number, episode?: number): string {
  return mediaType === 'movie'
    ? `${VIDEASY_BASE}/movie/${tmdbId}`
    : `${VIDEASY_BASE}/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`;
}

// ─── Main: discover quality options ──────────────────────

export async function discoverVideoSources(
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  season?: number,
  episode?: number,
  runtimeMinutes: number = 120,
): Promise<DiscoverResult> {
  const embedUrl = buildEmbedUrl(mediaType, tmdbId, season, episode);
  console.log(`[VideasyDownload] Options for ${embedUrl}`);

  const options: DownloadOption[] = QUALITIES.map((q) => ({
    quality: q,
    label: parseInt(q.replace('p', '')) >= 720 ? `${q} HD` : `${q} SD`,
    format: 'mp4',
    estimatedSize: estimateSize(q, runtimeMinutes),
    embedUrl,
  }));

  return { success: true, options };
}

// ─── Download: FFmpeg capture (likely fails for JS content) ──

export async function captureAndDownload(
  req: Request,
  res: Response,
  embedUrl: string,
  quality: string,
  filename: string,
): Promise<void> {
  if (!isQuality(quality)) quality = '720p';

  const maxRes = quality.replace('p', '');
  const bitrates: Record<string, string> = {
    '1080p': '8M', '720p': '4M', '480p': '1.5M', '360p': '800K',
  };
  const vBitrate = bitrates[quality] || '4M';

  console.log(`[VideasyDownload] FFmpeg capture: ${embedUrl} @ ${quality}`);

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Transfer-Encoding', 'chunked');
  res.setHeader('Access-Control-Allow-Origin', '*');

  const args = [
    '-hide_banner',
    '-user_agent', USER_AGENT,
    '-headers', `Referer: ${VIDEASY_BASE}/\r\nOrigin: ${VIDEASY_BASE}\r\n`,
    '-analyzeduration', '10M',
    '-probesize', '10M',
    '-i', embedUrl,
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-b:v', vBitrate,
    '-maxrate', vBitrate,
    '-bufsize', vBitrate,
    '-vf', `scale='min(${maxRes},iw)':min'(${maxRes},ih)':force_original_aspect_ratio=decrease`,
    '-c:a', 'aac',
    '-b:a', '128k',
    '-f', 'mp4',
    '-movflags', 'frag_keyframe+empty_moov+faststart',
    '-fflags', '+genpts+discardcorrupt',
    'pipe:1',
  ];

  const proc = spawn('ffmpeg', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });

  if (!proc.stdout || !proc.stderr) {
    if (!res.headersSent) res.status(500).json({ error: 'Failed to start FFmpeg', embedUrl });
    return;
  }

  let started = false;
  let failed = false;

  const startupTimer = setTimeout(() => {
    if (!started && !res.headersSent) {
      failed = true;
      proc.kill('SIGTERM');
      res.status(504).json({
        error: 'This video requires a browser to play (JavaScript-rendered).',
        embedUrl,
        fallback: 'open_in_browser',
      });
    }
  }, 30_000);

  proc.stdout.on('data', (chunk: Buffer) => {
    if (failed) return;
    if (!started) { started = true; clearTimeout(startupTimer); console.log(`[VideasyDownload] Streaming: ${filename}`); }
    try { res.write(chunk); } catch {}
  });

  proc.stderr.on('data', () => {});

  proc.on('close', (code) => {
    clearTimeout(startupTimer);
    console.log(`[VideasyDownload] FFmpeg code ${code}`);
    if (!res.headersSent) {
      failed = true;
      res.status(502).json({
        error: `FFmpeg exited (code ${code}). The video source requires a browser to play.`,
        embedUrl,
        fallback: 'open_in_browser',
      });
      return;
    }
    try { res.end(); } catch {}
  });

  proc.on('error', (err) => {
    clearTimeout(startupTimer);
    console.error('[VideasyDownload]', err.message);
    if (!res.headersSent) {
      failed = true;
      res.status(500).json({ error: `FFmpeg error: ${err.message}`, embedUrl, fallback: 'open_in_browser' });
    }
  });

  const timeout = setTimeout(() => {
    clearTimeout(startupTimer);
    proc.kill('SIGTERM');
    if (!res.headersSent) {
      failed = true;
      res.status(504).json({ error: 'Download timed out.', embedUrl, fallback: 'open_in_browser' });
    }
  }, TIMEOUT_MS);

  req.on('close', () => {
    clearTimeout(startupTimer);
    clearTimeout(timeout);
    try { proc.kill('SIGTERM'); } catch {}
  });
}
