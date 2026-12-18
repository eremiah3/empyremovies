

import { Router } from 'express';
import { spawn, type ChildProcess } from 'node:child_process';
import { resolveVidsrcSources, pickBestSource } from '../services/vidsrcSourceService.js';
import { getMovieDownloadLinks, getTVDownloadLinks, handleDownload } from '../services/downloader.js';
import type { CaptureOptions } from '../services/cocoaCutService.js';
import { captureAndStream } from '../services/cocoaCutService.js';
import { env } from '../config.js';

const router = Router();

const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes max remux

function sanitizeFilename(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9\s\-_.]/g, '').trim();
  return cleaned || fallback;
}

/**
 * Stream a download by remuxing the proxied HLS playlist with FFmpeg.
 *
 * The proxied playlist (`/api/stream/proxy/hls/*`) already rewrites Videasy's
 * .jpg-masked segments to clean .ts URLs served through our proxy, so FFmpeg
 * can consume them. We just remux to a single MP4 (stream copy) and stream it
 * with `Content-Disposition: attachment`.
 */
async function streamHlsDownload(
  req: import('express').Request,
  res: import('express').Response,
  proxyHlsUrl: string,
  filename: string,
): Promise<void> {
  const ffmpegArgs: string[] = [
    '-hide_banner',
    '-loglevel', 'error',
    '-i', proxyHlsUrl,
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
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to start FFmpeg download' });
    }
    return;
  }

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Transfer-Encoding', 'chunked');
  res.flushHeaders();

  let ffmpegStarted = false;
  let hasFailed = false;

  const startupTimeout = setTimeout(() => {
    if (!ffmpegStarted && !res.headersSent) {
      hasFailed = true;
      ffmpeg.kill('SIGTERM');
      res.status(504).json({ error: 'Download timed out waiting for FFmpeg.' });
    }
  }, 30_000);

  const downloadTimeout = setTimeout(() => {
    if (!hasFailed) {
      hasFailed = true;
      ffmpeg.kill('SIGTERM');
      if (!res.headersSent) {
        res.status(504).json({ error: 'Download timed out.' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  }, DOWNLOAD_TIMEOUT_MS);

  ffmpeg.stdout.on('data', (chunk: Buffer) => {
    if (!ffmpegStarted) {
      ffmpegStarted = true;
      clearTimeout(startupTimeout);
    }

    if (!res.writableEnded) {
      res.write(chunk);
    }
  });

  ffmpeg.stdout.on('end', () => {
    clearTimeout(downloadTimeout);
    if (!res.writableEnded) {
      res.end();
    }
  });

  ffmpeg.stderr.on('data', (chunk: Buffer) => {
    const message = chunk.toString('utf8').trim();
    if (message && !ffmpegStarted) {
      ffmpegStarted = true;
      clearTimeout(startupTimeout);
    }
    console.error('[Download] FFmpeg stderr:', message);
  });

  ffmpeg.on('close', (code: number | null) => {
    clearTimeout(startupTimeout);
    clearTimeout(downloadTimeout);
    if (!hasFailed && code !== 0) {
      hasFailed = true;
      if (!res.headersSent) {
        res.status(502).json({ error: `Download capture failed (FFmpeg code ${code}).` });
      } else if (!res.writableEnded) {
        try { res.end(); } catch {};
      }
    } else if (!hasFailed && res.headersSent && !res.writableEnded) {
      try { res.end(); } catch {};
    }
  });

  ffmpeg.on('error', (err: Error) => {
    clearTimeout(startupTimeout);
    clearTimeout(downloadTimeout);
    hasFailed = true;
    console.error('[Download] FFmpeg error:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: `FFmpeg error: ${err.message}` });
    }
  });

  req.on('close', () => {
    clearTimeout(startupTimeout);
    clearTimeout(downloadTimeout);
    if (!ffmpeg.killed) ffmpeg.kill('SIGTERM');
  });
}

// ─── Legacy: Estimated Quality Options (fallback) ─────

router.get('/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(String(req.params.tmdbId), 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }
    const result = await getMovieDownloadLinks(tmdbId);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Downloads] Movie error:', message);
    res.status(500).json({ error: message });
  }
});

router.get('/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(String(req.params.tmdbId), 10);
    const season = parseInt(String(req.params.season), 10);
    const episode = parseInt(String(req.params.episode), 10);
    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }
    const result = await getTVDownloadLinks(tmdbId, season, episode);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Downloads] TV error:', message);
    res.status(500).json({ error: message });
  }
});

// ─── Discover available quality options ───────────────

/**
 * GET /api/downloads/discover/movie/:tmdbId
 * Returns quality options for a movie. Each option has an embed URL
 * that the client can use for FFmpeg capture or browser-based download.
 */
router.get('/discover/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(String(req.params.tmdbId), 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    console.log(`[Downloads] Discovering sources for movie ${tmdbId}`);
    const resolved = await resolveVidsrcSources({ mediaType: 'movie', tmdbId });
    const best = await pickBestSource(resolved.sources);

    const title = (req.query.title as string) || `movie_${tmdbId}`;
    const safeTitle = title.replace(/[^a-zA-Z0-9\s\-_]/g, '').trim() || `movie_${tmdbId}`;

    const links = resolved.sources.map((src, idx) => ({
      id: `source_${idx}`,
      quality: src.quality,
      format: src.type,
      filename: `${safeTitle}_${src.quality}.mp4`,
      size: undefined,
      url: best ? `/api/downloads/proxy/${encodeURIComponent(Buffer.from(best.url).toString('base64url'))}?quality=${src.quality}&filename=${encodeURIComponent(`${safeTitle}_${src.quality}.mp4`)}` : resolved.embedUrl,
    }));

    res.json({ status: 'completed', source: 'vidsrc', results: links, embedUrl: resolved.embedUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Downloads] Discover movie error:', message);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/downloads/discover/tv/:tmdbId/:season/:episode
 * Returns quality options for a TV episode.
 */
router.get('/discover/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(String(req.params.tmdbId), 10);
    const season = parseInt(String(req.params.season), 10);
    const episode = parseInt(String(req.params.episode), 10);
    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }

    console.log(`[Downloads] Discovering sources for TV ${tmdbId} S${season}E${episode}`);
    const resolved = await resolveVidsrcSources({ mediaType: 'tv', tmdbId, season, episode });
    const best = await pickBestSource(resolved.sources);

    const title = `tv_${tmdbId}_s${season}e${episode}`;

    const links = resolved.sources.map((src, idx) => ({
      id: `source_${idx}`,
      quality: src.quality,
      format: src.type,
      filename: `${title}_${src.quality}.mp4`,
      size: undefined,
      url: best ? `/api/downloads/proxy/${encodeURIComponent(Buffer.from(best.url).toString('base64url'))}?quality=${src.quality}&filename=${encodeURIComponent(`${title}_${src.quality}.mp4`)}` : resolved.embedUrl,
    }));

    res.json({ status: 'completed', source: 'vidsrc', results: links, embedUrl: resolved.embedUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Downloads] Discover TV error:', message);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/downloads/stream/movie/:tmdbId
 * Remuxes the proxied HLS playlist to a single MP4 and serves it as an
 * attachment download. Uses the real Videasy source (not the JS embed page).
 */
router.get('/stream/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(String(req.params.tmdbId), 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    const title = sanitizeFilename((req.query.title as string) || `movie_${tmdbId}`, `movie_${tmdbId}`);
    const quality = (req.query.quality as string) || '720p';
    const filename = `${title}_${quality}.mp4`;

    // Resolve the actual Vidsrc source first — some movies return non-HLS
    // URLs (HTML pages, DASH, direct MP4) that can't be proxied as HLS.
    const resolved = await resolveVidsrcSources({ mediaType: 'movie', tmdbId });
    const best = await pickBestSource(resolved.sources);
    if (!best) {
      res.status(404).json({ error: 'No playable source found for this movie' });
      return;
    }

    if (best.type === 'hls') {
      // HLS: remux through our proxy (rewrites .jpg-masked segments to .ts)
      const proxyUrl = `http://127.0.0.1:${env.PORT}/api/stream/proxy/hls/movie/${tmdbId}.m3u8`;
      streamHlsDownload(req, res, proxyUrl, filename);
    } else if (best.type === 'mp4' || best.type === 'webm') {
      // Direct video file: redirect the browser to the CDN URL
      res.redirect(best.url);
    } else if (best.type === 'dash') {
      // DASH: FFmpeg can consume .mpd manifests directly
      streamHlsDownload(req, res, best.url, filename);
    } else {
      // Unknown/HTML source or no best source found — use CocoCut-style FFmpeg capture
      // from the Vidsrc embed URL. This works like the CocoCut browser extension.
      const opts: CaptureOptions = {
        mediaType: 'movie',
        tmdbId,
        quality: (req.query.quality as string) || '720p',
        filename: filename.replace('.mp4', '') + '.mp4',
      };
      await captureAndStream(req, res, opts);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
});

/**
 * GET /api/downloads/stream/tv/:tmdbId/:season/:episode
 * Remuxes the proxied HLS playlist to a single MP4 and serves it as an
 * attachment download.
 */
router.get('/stream/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(String(req.params.tmdbId), 10);
    const season = parseInt(String(req.params.season), 10);
    const episode = parseInt(String(req.params.episode), 10);
    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }

    const title = sanitizeFilename((req.query.title as string) || `tv_${tmdbId}_s${season}e${episode}`, `tv_${tmdbId}_s${season}e${episode}`);
    const quality = (req.query.quality as string) || '720p';
    const filename = `${title}_${quality}.mp4`;

    // Resolve the actual Vidsrc source first (see movie route comment).
    const resolved = await resolveVidsrcSources({ mediaType: 'tv', tmdbId, season, episode });
    const best = await pickBestSource(resolved.sources);
    if (!best) {
      res.status(404).json({ error: 'No playable source found for this episode' });
      return;
    }

    if (best.type === 'hls') {
      const proxyUrl = `http://127.0.0.1:${env.PORT}/api/stream/proxy/hls/tv/${tmdbId}/${season}/${episode}.m3u8`;
      streamHlsDownload(req, res, proxyUrl, filename);
    } else if (best.type === 'mp4' || best.type === 'webm') {
      res.redirect(best.url);
    } else if (best.type === 'dash') {
      streamHlsDownload(req, res, best.url, filename);
    } else {
      // Unknown/HTML source or no best source found — use CocoCut-style FFmpeg capture
      // from the Vidsrc embed URL. This works like the CocoCut browser extension.
      const opts: CaptureOptions = {
        mediaType: 'tv',
        tmdbId,
        season,
        episode,
        quality: (req.query.quality as string) || '720p',
        filename: filename.replace('.mp4', '') + '.mp4',
      };
      await captureAndStream(req, res, opts);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
});

/**
 * GET /api/downloads/proxy/:encodedUrl
 * Proxies a discovered video URL directly to the client as a download.
 * The URL is base64url-encoded to avoid issues with special characters.
 */
router.get('/proxy/:encodedUrl', async (req, res) => {
  try {
    const encodedUrl = req.params.encodedUrl;
    let videoUrl: string;
    try {
      videoUrl = Buffer.from(encodedUrl, 'base64url').toString('utf-8');
    } catch {
      videoUrl = decodeURIComponent(encodedUrl);
    }

    // Validate URL
    try {
      new URL(videoUrl);
    } catch {
      res.status(400).json({ error: 'Invalid video URL' });
      return;
    }

    const filename = (req.query.filename as string) || 'download.mp4';
    const safeFilename = filename.replace(/[^a-zA-Z0-9\s\-_.]/g, '').trim() || 'download.mp4';

    const quality = (req.query.quality as string) || '720p';
    res.redirect(videoUrl);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Downloads] Proxy error:', message);
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
});

export default router;
