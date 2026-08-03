/**
 * Streaming Routes
 *
 * API endpoints for streaming video content through our custom player.
 * FFmpeg captures video from Videasy's embed player in real-time and
 * streams it as MP4 to our custom HLS.js/VideoPlayer.
 *
 * Endpoints:
 *   GET /api/stream/videasy/movie/:tmdbId        — Discover available streams
 *   GET /api/stream/videasy/tv/:tmdbId/:season/:episode  — Discover TV streams
 *   GET /api/stream/play/movie/:tmdbId           — Get stream URL (aliased)
 *   GET /api/stream/play/tv/:tmdbId/:season/:episode     — Get TV stream URL
 *   GET /api/stream/capture/videasy/movie/:tmdbId        — Stream a movie (real-time FFmpeg)
 *   GET /api/stream/capture/videasy/tv/:tmdbId/:season/:episode  — Stream TV (real-time FFmpeg)
 *   GET /api/stream/subtitles/:tmdbId            — Get subtitles
 */

import { Router } from 'express';
import { Readable } from 'node:stream';
import { spawn, type ChildProcess } from 'node:child_process';
import {
  getVideasyMovieStream,
  getVideasyTVStream,
  startVideasyStream,
  formatVideasyResponse,
} from '../services/videasyCaptureService.js';
import { resolveVideasySources, pickBestHls } from '../services/videasySourceService.js';
import { getSubtitles } from '../services/subtitleService.js';

const router = Router();

// ─── HLS Proxy helpers (real Videasy sources) ──────────

const PROXY_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const PROXY_REFERER = 'https://player.videasy.to/';

function b64u(input: string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * Fetch an upstream URL through the proxy.
 *
 * IMPORTANT: The timeout only applies to WAITING FOR RESPONSE HEADERS, not
 * to streaming the body. `AbortSignal.timeout()` aborts the entire fetch —
 * including the body — after N ms, which is fatal for large 1080p TS segments:
 * the CDN host may be reachable but the segment body can take longer than 15s
 * to download, causing "The operation was aborted due to timeout" on every
 * segment. Here we abort only if headers don't arrive within the timeout, then
 * let the body stream as long as needed (until the client disconnects).
 */
async function proxyFetch(url: string, timeoutMs = 90_000, retries = 2): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error('Timed out waiting for upstream response'));
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': PROXY_UA, Referer: PROXY_REFERER },
        signal: controller.signal,
      });
      return response;
    } catch (err) {
      if (attempt >= retries) throw err;
      console.warn(`[Stream] proxyFetch retry ${attempt + 1} for ${url}:`, (err as Error)?.message ?? err);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Failed to fetch upstream URL');
}

function absoluteUrl(baseUrl: string, ref: string): string {
  return new URL(ref, baseUrl).href;
}

/**
 * Rewrite an HLS playlist so child playlists and segments are served
 * through our proxy with .ts/.m3u8 extensions. FFmpeg's HLS demuxer
 * rejects Videasy's .jpg-masked segment URLs by its extension whitelist,
 * so we present clean .ts URLs that resolve to the real segments.
 */
function rewriteHlsPlaylist(playlist: string, baseUrl: string): string {
  const lines = playlist.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Rewrite encryption key URIs through the proxy too
    if (trimmed.startsWith('#EXT-X-KEY')) {
      const uriMatch = trimmed.match(/URI="([^"]+)"/);
      if (uriMatch) {
        const abs = absoluteUrl(baseUrl, uriMatch[1]);
        const proxied = `/api/stream/proxy/seg/${b64u(abs)}.key`;
        out.push(trimmed.replace(/URI="[^"]+"/, `URI="${proxied}"`));
        continue;
      }
    }

    if (trimmed.startsWith('#') || trimmed === '') {
      out.push(line);
      continue;
    }

    const abs = absoluteUrl(baseUrl, trimmed);
    const prev = out[out.length - 1] ?? '';
    const isChildPlaylist = prev.trim().startsWith('#EXT-X-STREAM-INF');
    if (isChildPlaylist) {
      out.push(`/api/stream/proxy/pl/${b64u(abs)}.m3u8`);
    } else {
      out.push(`/api/stream/proxy/seg/${b64u(abs)}.ts`);
    }
  }
  return out.join('\n');
}

function streamUpstream(upstream: Response, res: import('express').Response): void {
  res.setHeader('Content-Type', 'video/MP2T');
  const length = upstream.headers.get('content-length');
  if (length) res.setHeader('Content-Length', length);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, max-age=300');
  const body = Readable.fromWeb(upstream.body as never);

  body.on('error', (err) => {
    console.error('[Stream] Segment proxy upstream error:', err?.message ?? err);
    if (!res.writableEnded) {
      try { res.end(); } catch { /* ignore */ }
    }
  });

  res.on('close', () => {
    try { body.destroy(); } catch { /* ignore */ }
  });

  body.pipe(res);
}

// ─── Discover Movie Streams ──────────────────────────

router.get('/videasy/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    console.log(`[Stream] Discovering movie streams for TMDB ${tmdbId}`);
    const result = await getVideasyMovieStream(tmdbId);
    res.json(formatVideasyResponse(result));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Movie discovery error:', message);
    res.status(500).json({ error: message });
  }
});

// ─── Discover TV Episode Streams ─────────────────────

router.get('/videasy/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    const season = parseInt(req.params.season, 10);
    const episode = parseInt(req.params.episode, 10);

    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }

    console.log(`[Stream] Discovering TV streams for TMDB ${tmdbId} S${season}E${episode}`);
    const result = await getVideasyTVStream(tmdbId, season, episode);
    res.json(formatVideasyResponse(result));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] TV discovery error:', message);
    res.status(500).json({ error: message });
  }
});

// ─── Capture & Stream Movie (FFmpeg real-time) ──────

router.get('/capture/videasy/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    const quality = (req.query.quality as string) || '720p';
    const embedUrl = `https://player.videasy.net/movie/${tmdbId}`;

    console.log(`[Stream] Capturing movie ${tmdbId} at ${quality} from ${embedUrl}`);
    startVideasyStream(req, res, embedUrl, quality);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
});

// ─── Capture & Stream TV Episode (FFmpeg real-time) ─

router.get('/capture/videasy/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    const season = parseInt(req.params.season, 10);
    const episode = parseInt(req.params.episode, 10);

    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }

    const quality = (req.query.quality as string) || '720p';
    const embedUrl = `https://player.videasy.net/tv/${tmdbId}/${season}/${episode}`;

    console.log(`[Stream] Capturing TV ${tmdbId} S${season}E${episode} at ${quality} from ${embedUrl}`);
    startVideasyStream(req, res, embedUrl, quality);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
});

// ─── HLS Proxy: resolve real Videasy source & serve rewritten playlist ──

/**
 * GET /api/stream/proxy/hls/movie/:tmdbId
 * Resolves the real Videasy HLS playlist for a movie, rewrites segment
 * URLs to our proxy (with .ts extensions so FFmpeg/hls.js accept them),
 * and returns the proxied playlist.
 */
router.get('/proxy/hls/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    const resolved = await resolveVideasySources({ mediaType: 'movie', tmdbId });
    const best = pickBestHls(resolved.sources);
    if (!best) {
      res.status(404).json({ error: 'No playable source found for this movie' });
      return;
    }

    const upstream = await proxyFetch(best.url);
    if (!upstream.ok) {
      res.status(502).json({ error: `Upstream playlist request failed (${upstream.status})` });
      return;
    }

    const playlist = await upstream.text();
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(rewriteHlsPlaylist(playlist, best.url));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Movie HLS proxy error:', message);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/stream/proxy/hls/tv/:tmdbId/:season/:episode
 * Same as above for TV episodes.
 */
router.get('/proxy/hls/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    const season = parseInt(req.params.season, 10);
    const episode = parseInt(req.params.episode, 10);
    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }

    const resolved = await resolveVideasySources({
      mediaType: 'tv',
      tmdbId,
      season,
      episode,
    });
    const best = pickBestHls(resolved.sources);
    if (!best) {
      res.status(404).json({ error: 'No playable source found for this episode' });
      return;
    }

    const upstream = await proxyFetch(best.url);
    if (!upstream.ok) {
      res.status(502).json({ error: `Upstream playlist request failed (${upstream.status})` });
      return;
    }

    const playlist = await upstream.text();
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(rewriteHlsPlaylist(playlist, best.url));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] TV HLS proxy error:', message);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/stream/proxy/pl/:encoded.m3u8
 * Fetches a child HLS playlist (master → media) and rewrites its segments.
 */
router.get('/proxy/pl/:encoded', async (req, res) => {
  try {
    const raw = req.params.encoded;
    // NOTE: ".m3u8" is 4 letters + the dot = 5 characters, so we strip exactly 5.
    // Using slice(0, -6) would also chop off one base64 character and corrupt the URL.
    const encoded = raw.endsWith('.m3u8') ? raw.slice(0, -5) : raw;
    const target = Buffer.from(encoded, 'base64url').toString('utf-8');
    new URL(target); // validate

    const upstream = await proxyFetch(target);
    if (!upstream.ok) {
      res.status(502).json({ error: `Upstream playlist request failed (${upstream.status})` });
      return;
    }

    const playlist = await upstream.text();
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(rewriteHlsPlaylist(playlist, target));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Playlist proxy error:', message);
    res.status(502).json({ error: message });
  }
});

/**
 * GET /api/stream/proxy/seg/:encoded.ts
 * Fetches a real Videasy HLS segment (masked as .jpg upstream) and serves
 * it with the correct video/MP2T content-type. The .ts extension satisfies
 * FFmpeg's HLS segment-extension whitelist.
 */
router.get('/proxy/seg/:encoded', async (req, res) => {
  try {
    const raw = req.params.encoded;
    const encoded = raw.replace(/\.(ts|key|jpg|m3u8)$/, '');
    const target = Buffer.from(encoded, 'base64url').toString('utf-8');
    new URL(target); // validate

    const upstream = await proxyFetch(target);
    if (!upstream.ok) {
      res.status(502).json({ error: `Upstream segment request failed (${upstream.status})` });
      return;
    }

    streamUpstream(upstream, res);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Segment proxy error:', message);
    if (!res.headersSent) {
      res.status(502).json({ error: message });
    } else {
      res.end();
    }
  }
});

function streamHlsAsMp4(req: import('express').Request, res: import('express').Response, manifestUrl: string, filename: string): void {
  const ffmpegArgs: string[] = [
    '-y',
    '-i', manifestUrl,
    '-c', 'copy',
    '-bsf:a', 'aac_adtstoasc',
    '-movflags', 'frag_keyframe+empty_moov+faststart',
    '-f', 'mp4',
    'pipe:1',
  ];

  const ffmpeg: ChildProcess = spawn('ffmpeg', ffmpegArgs, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (!ffmpeg.stdout || !ffmpeg.stderr) {
    if (!res.headersSent) res.status(500).json({ error: 'Failed to start FFmpeg remux' });
    return;
  }

  let started = false;
  const startupTimer = setTimeout(() => {
    if (!started && !res.headersSent) {
      ffmpeg.kill('SIGTERM');
      res.status(504).json({ error: 'Timed out waiting for FFmpeg output' });
    }
  }, 30_000);

  ffmpeg.stdout.on('data', (chunk: Buffer) => {
    if (!started) {
      started = true;
      clearTimeout(startupTimer);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Transfer-Encoding', 'chunked');
    }
    try {
      res.write(chunk);
    } catch {
      ffmpeg.kill('SIGTERM');
    }
  });

  ffmpeg.stdout.on('error', () => {
    if (!res.headersSent) res.status(502).json({ error: 'FFmpeg output stream failed' });
  });

  ffmpeg.stderr.on('data', () => {});

  ffmpeg.on('close', (code) => {
    clearTimeout(startupTimer);
    if (!res.headersSent) {
      res.status(code === 0 ? 502 : 500).json({ error: `FFmpeg exited with code ${code}` });
      return;
    }
    try { res.end(); } catch {}
  });

  ffmpeg.on('error', () => {
    clearTimeout(startupTimer);
    if (!res.headersSent) res.status(500).json({ error: 'Failed to launch FFmpeg' });
  });

  req.on('close', () => {
    clearTimeout(startupTimer);
    ffmpeg.kill('SIGTERM');
  });
}

// ─── Play movie (returns direct Videasy HLS URL) ────

router.get('/play/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    const resolved = await resolveVideasySources({ mediaType: 'movie', tmdbId });
    const best = pickBestHls(resolved.sources);
    if (!best) {
      res.status(404).json({ error: 'No playable source found for this movie' });
      return;
    }

    // Return the ACTUAL protocol of the picked source (Nollywood and other
    // niche content may only have DASH or MP4 — don't label them as HLS).
    const protocol = best.type === 'hls' ? 'hls' : best.type === 'dash' ? 'dash' : 'mp4';
    const url = protocol === 'hls'
      ? `/api/stream/proxy/hls/movie/${tmdbId}`
      : best.url;
    console.log(`[Stream] Play movie ${tmdbId}: ${best.quality} ${protocol.toUpperCase()} (proxied)`);
    res.json({
      url,
      protocol,
      quality: best.quality,
      title: resolved.title,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Play movie error:', message);
    res.status(500).json({ error: message });
  }
});

// ─── Direct HLS manifest URL (browser or external player) ─────
router.get('/manifest/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    const resolved = await resolveVideasySources({ mediaType: 'movie', tmdbId });
    const best = pickBestHls(resolved.sources);
    if (!best) {
      res.status(404).json({ error: 'No playable source found for this movie' });
      return;
    }

    // Return the ACTUAL protocol of the picked source. Nollywood and other
    // niche content often only has DASH (.mpd) or direct MP4 sources — if we
    // label those as 'hls' the player tries to parse them as HLS and fails.
    const protocol = best.type === 'hls' ? 'hls' : best.type === 'dash' ? 'dash' : 'mp4';
    const manifestUrl = protocol === 'hls'
      ? `${req.protocol}://${req.get('host')}/api/stream/proxy/hls/movie/${tmdbId}.m3u8`
      : best.url;
    res.json({
      url: manifestUrl,
      protocol,
      quality: best.quality,
      title: resolved.title,
      // Embedded Videasy subtitles from the decrypted source payload.
      subtitles: resolved.subtitles ?? [],
      // Fallback embed URL if Videasy source fails to play.
      fallbackUrl: `https://vidsrc.to/embed/movie/${tmdbId}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Movie manifest error:', message);
    res.status(500).json({ error: message });
  }
});

router.get('/manifest/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    const season = parseInt(req.params.season, 10);
    const episode = parseInt(req.params.episode, 10);
    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }

    const resolved = await resolveVideasySources({ mediaType: 'tv', tmdbId, season, episode });
    const best = pickBestHls(resolved.sources);
    if (!best) {
      res.status(404).json({ error: 'No playable source found for this episode' });
      return;
    }

    // Return the ACTUAL protocol of the picked source (see movie comment).
    const protocol = best.type === 'hls' ? 'hls' : best.type === 'dash' ? 'dash' : 'mp4';
    const manifestUrl = protocol === 'hls'
      ? `${req.protocol}://${req.get('host')}/api/stream/proxy/hls/tv/${tmdbId}/${season}/${episode}.m3u8`
      : best.url;
    res.json({
      url: manifestUrl,
      protocol,
      quality: best.quality,
      title: resolved.title,
      // Embedded Videasy subtitles from the decrypted source payload.
      subtitles: resolved.subtitles ?? [],
      // Fallback embed URL if Videasy source fails to play.
      fallbackUrl: `https://vidsrc.to/embed/tv/${tmdbId}/${season}/${episode}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] TV manifest error:', message);
    res.status(500).json({ error: message });
  }
});

router.get('/download/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    const title = (req.query.title as string) || `movie_${tmdbId}`;
    const safeTitle = title.replace(/[^a-zA-Z0-9\s\-_.]/g, '').trim() || `movie_${tmdbId}`;
    const manifestUrl = `${req.protocol}://${req.get('host')}/api/stream/proxy/hls/movie/${tmdbId}`;
    streamHlsAsMp4(req, res, manifestUrl, `${safeTitle}.mp4`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Movie download error:', message);
    if (!res.headersSent) res.status(500).json({ error: message });
  }
});

router.get('/download/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    const season = parseInt(req.params.season, 10);
    const episode = parseInt(req.params.episode, 10);
    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }

    const title = (req.query.title as string) || `tv_${tmdbId}_s${season}e${episode}`;
    const safeTitle = title.replace(/[^a-zA-Z0-9\s\-_.]/g, '').trim() || `tv_${tmdbId}_s${season}e${episode}`;
    const manifestUrl = `${req.protocol}://${req.get('host')}/api/stream/proxy/hls/tv/${tmdbId}/${season}/${episode}`;
    streamHlsAsMp4(req, res, manifestUrl, `${safeTitle}.mp4`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] TV download error:', message);
    if (!res.headersSent) res.status(500).json({ error: message });
  }
});

// ─── Play TV (returns direct Videasy HLS URL) ──────

router.get('/play/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    const season = parseInt(req.params.season, 10);
    const episode = parseInt(req.params.episode, 10);

    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }

    const resolved = await resolveVideasySources({
      mediaType: 'tv',
      tmdbId,
      season,
      episode,
    });
    const best = pickBestHls(resolved.sources);
    if (!best) {
      res.status(404).json({ error: 'No playable source found for this episode' });
      return;
    }

    // Return the ACTUAL protocol of the picked source (see movie comment).
    const protocol = best.type === 'hls' ? 'hls' : best.type === 'dash' ? 'dash' : 'mp4';
    const url = protocol === 'hls'
      ? `/api/stream/proxy/hls/tv/${tmdbId}/${season}/${episode}`
      : best.url;
    console.log(`[Stream] Play TV ${tmdbId} S${season}E${episode}: ${best.quality} ${protocol.toUpperCase()} (proxied)`);
    res.json({
      url,
      protocol,
      quality: best.quality,
      title: resolved.title,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] TV play error:', message);
    res.status(500).json({ error: message });
  }
});

// ─── Subtitles ──────────────────────────────────────

router.get('/subtitles/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    const mediaType = (req.query.type as string) === 'tv' ? 'tv' : 'movie';
    const season = req.query.season ? parseInt(req.query.season as string, 10) : undefined;
    const episode = req.query.episode ? parseInt(req.query.episode as string, 10) : undefined;

    const result = await getSubtitles({
      tmdbId,
      mediaType,
      season,
      episode,
    });

    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Subtitle error:', message);
    res.status(500).json({ error: message });
  }
});

export default router;
