/**
 * Streaming Routes
 *
 * Primary: Videasy HLS/DASH (with TMDB original_language → primaryLanguage).
 * Fallback: Vidsrc embed when Videasy has no playable source.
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
import { resolvePlayableVtt, getSubtitles } from '../services/subtitleService.js';

const router = Router();

const PROXY_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const PROXY_REFERER = 'https://player.videasy.to/';

function b64u(input: string): string {
  return Buffer.from(input).toString('base64url');
}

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
      console.warn(
        `[Stream] proxyFetch retry ${attempt + 1} for ${url}:`,
        (err as Error)?.message ?? err,
      );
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

function rewriteHlsPlaylist(playlist: string, baseUrl: string): string {
  const lines = playlist.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('#EXT-X-KEY')) {
      const uriMatch = trimmed.match(/URI="([^"]+)"/);
      if (uriMatch) {
        const abs = absoluteUrl(baseUrl, uriMatch[1]);
        const proxied = `/api/stream/proxy/seg/${b64u(abs)}.key`;
        out.push(trimmed.replace(/URI="[^"]+"/, `URI="${proxied}"`));
        continue;
      }
    }

    if (trimmed.startsWith('#EXT-X-MEDIA')) {
      const uriMatch = trimmed.match(/URI="([^"]+)"/);
      if (uriMatch) {
        const abs = absoluteUrl(baseUrl, uriMatch[1]);
        const proxied = `/api/stream/proxy/pl/${b64u(abs)}.m3u8`;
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
    const isChildLevel = prev.trim().startsWith('#EXT-X-STREAM-INF');
    if (isChildLevel) {
      out.push(`/api/stream/proxy/pl/${b64u(abs)}.m3u8`);
    } else {
      out.push(`/api/stream/proxy/seg/${b64u(abs)}.ts`);
    }
  }
  return out.join('\n');
}

function extractHlsSubtitles(
  playlist: string,
  baseUrl: string,
): Array<{ file: string; label: string; kind: string }> {
  const subtitles: Array<{ file: string; label: string; kind: string }> = [];
  const lines = playlist.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('#EXT-X-MEDIA')) continue;

    const typeMatch = trimmed.match(/TYPE=([A-Z]+)/);
    if (!typeMatch || typeMatch[1] !== 'SUBTITLES') continue;

    const nameMatch = trimmed.match(/(?:NAME|LANGUAGE)="([^"]*)"/);
    const uriMatch = trimmed.match(/URI="([^"]+)"/);
    const langMatch = trimmed.match(/LANGUAGE="([^"]*)"/);

    if (!uriMatch) continue;

    const label = nameMatch?.[1] || langMatch?.[1] || 'Unknown';
    const abs = absoluteUrl(baseUrl, uriMatch[1]);

    subtitles.push({
      file: `/api/stream/proxy/pl/${b64u(abs)}.m3u8`,
      label,
      kind: 'subtitles',
    });
  }

  return subtitles;
}

async function getHlsSubtitles(
  url: string,
): Promise<Array<{ file: string; label: string; kind: string }>> {
  try {
    if (!url.includes('.m3u8')) return [];
    const upstream = await proxyFetch(url, 10_000, 1);
    if (!upstream.ok) return [];
    const playlist = await upstream.text();
    return extractHlsSubtitles(playlist, url);
  } catch {
    return [];
  }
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
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
  });

  res.on('close', () => {
    try {
      body.destroy();
    } catch {
      /* ignore */
    }
  });

  body.pipe(res);
}

// ─── Discover ────────────────────────────────────────────

router.get('/videasy/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }
    const result = await getVideasyMovieStream(tmdbId);
    res.json(formatVideasyResponse(result));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Movie discovery error:', message);
    res.status(500).json({ error: message });
  }
});

router.get('/videasy/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    const season = parseInt(req.params.season, 10);
    const episode = parseInt(req.params.episode, 10);
    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }
    const result = await getVideasyTVStream(tmdbId, season, episode);
    res.json(formatVideasyResponse(result));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] TV discovery error:', message);
    res.status(500).json({ error: message });
  }
});

// ─── Capture (legacy) ────────────────────────────────────

router.get('/capture/videasy/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }
    const quality = (req.query.quality as string) || '720p';
    startVideasyStream(req, res, `https://player.videasy.net/movie/${tmdbId}`, quality);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (!res.headersSent) res.status(500).json({ error: message });
  }
});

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
    startVideasyStream(
      req,
      res,
      `https://player.videasy.net/tv/${tmdbId}/${season}/${episode}`,
      quality,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (!res.headersSent) res.status(500).json({ error: message });
  }
});

// ─── HLS Proxy ───────────────────────────────────────────

router.get('/proxy/hls/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(String(req.params.tmdbId).replace(/\.m3u8$/i, ''), 10);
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

    console.log(
      `[Stream] HLS movie ${tmdbId} → ${best.quality} lang=${resolved.originalLanguage || 'n/a'}`,
    );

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

router.get('/proxy/hls/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(String(req.params.tmdbId).replace(/\.m3u8$/i, ''), 10);
    const season = parseInt(String(req.params.season), 10);
    const episode = parseInt(String(req.params.episode).replace(/\.m3u8$/i, ''), 10);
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

    console.log(
      `[Stream] HLS tv ${tmdbId} S${season}E${episode} → ${best.quality} lang=${resolved.originalLanguage || 'n/a'}`,
    );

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

router.get('/proxy/pl/:encoded', async (req, res) => {
  try {
    const raw = req.params.encoded;
    const encoded = raw.endsWith('.m3u8') ? raw.slice(0, -5) : raw;
    const target = Buffer.from(encoded, 'base64url').toString('utf-8');
    new URL(target);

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

router.get('/proxy/seg/:encoded', async (req, res) => {
  try {
    const raw = req.params.encoded;
    const encoded = raw.replace(/\.(ts|key|jpg|m3u8)$/, '');
    const target = Buffer.from(encoded, 'base64url').toString('utf-8');
    new URL(target);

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

router.get('/proxy/subtitle', async (req, res) => {
  try {
    const encoded = req.query.url as string;
    if (!encoded) {
      res.status(400).json({ error: 'Missing url parameter' });
      return;
    }
    const target = Buffer.from(encoded, 'base64url').toString('utf-8');
    new URL(target);

    const vtt = await resolvePlayableVtt(target);
    if (!vtt) {
      res.status(502).json({ error: 'Could not resolve a playable subtitle track' });
      return;
    }

    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(vtt);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Subtitle proxy error:', message);
    res.status(502).json({ error: message });
  }
});

function streamHlsAsMp4(
  req: import('express').Request,
  res: import('express').Response,
  manifestUrl: string,
  filename: string,
): void {
  const ffmpegArgs: string[] = [
    '-y',
    '-i',
    manifestUrl,
    '-c',
    'copy',
    '-bsf:a',
    'aac_adtstoasc',
    '-movflags',
    'frag_keyframe+empty_moov+faststart',
    '-f',
    'mp4',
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
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(filename)}"`,
      );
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
    try {
      res.end();
    } catch {
      /* ignore */
    }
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

// ─── Play / Manifest ─────────────────────────────────────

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

    const protocol = best.type === 'hls' ? 'hls' : best.type === 'dash' ? 'dash' : 'mp4';
    const url =
      protocol === 'hls' ? `/api/stream/proxy/hls/movie/${tmdbId}` : best.url;

    console.log(
      `[Stream] Play movie ${tmdbId}: ${best.quality} ${protocol.toUpperCase()} lang=${resolved.originalLanguage || 'n/a'}`,
    );

    res.json({
      url,
      protocol,
      quality: best.quality,
      title: resolved.title,
      originalLanguage: resolved.originalLanguage ?? null,
      fallbackUrl: `https://vidsrc.to/embed/movie/${tmdbId}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Play movie error:', message);
    res.status(500).json({ error: message });
  }
});

router.get('/manifest/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    try {
      const resolved = await resolveVideasySources({ mediaType: 'movie', tmdbId });
      const best = pickBestHls(resolved.sources);
      if (best) {
        const protocol =
          best.type === 'hls' ? 'hls' : best.type === 'dash' ? 'dash' : 'mp4';
        const manifestUrl =
          protocol === 'hls'
            ? `${req.protocol}://${req.get('host')}/api/stream/proxy/hls/movie/${tmdbId}.m3u8`
            : best.url;

        const hlsSubs = protocol === 'hls' ? await getHlsSubtitles(best.url) : [];
        console.log(
          `[Stream] Movie ${tmdbId} Videasy (${best.quality} ${protocol}) lang=${resolved.originalLanguage || 'n/a'}`,
        );
        res.json({
          url: manifestUrl,
          protocol,
          quality: best.quality,
          title: resolved.title,
          originalLanguage: resolved.originalLanguage ?? null,
          subtitles: hlsSubs.length > 0 ? hlsSubs : (resolved.subtitles ?? []),
          fallbackUrl: `https://vidsrc.to/embed/movie/${tmdbId}`,
        });
        return;
      }
    } catch (videasyErr) {
      console.warn(
        `[Stream] Videasy failed for movie ${tmdbId}:`,
        videasyErr instanceof Error ? videasyErr.message : videasyErr,
      );
    }

    console.log(`[Stream] Movie ${tmdbId} falling back to Vidsrc embed`);
    res.json({
      url: `https://vidsrc.to/embed/movie/${tmdbId}`,
      protocol: 'embed',
      quality: 'auto',
      title: `Movie ${tmdbId}`,
      originalLanguage: null,
      subtitles: [],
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

    try {
      const resolved = await resolveVideasySources({
        mediaType: 'tv',
        tmdbId,
        season,
        episode,
      });
      const best = pickBestHls(resolved.sources);
      if (best) {
        const protocol =
          best.type === 'hls' ? 'hls' : best.type === 'dash' ? 'dash' : 'mp4';
        const manifestUrl =
          protocol === 'hls'
            ? `${req.protocol}://${req.get('host')}/api/stream/proxy/hls/tv/${tmdbId}/${season}/${episode}.m3u8`
            : best.url;

        const hlsSubs = protocol === 'hls' ? await getHlsSubtitles(best.url) : [];
        console.log(
          `[Stream] TV ${tmdbId} S${season}E${episode} Videasy (${best.quality} ${protocol}) lang=${resolved.originalLanguage || 'n/a'}`,
        );
        res.json({
          url: manifestUrl,
          protocol,
          quality: best.quality,
          title: resolved.title,
          originalLanguage: resolved.originalLanguage ?? null,
          subtitles: hlsSubs.length > 0 ? hlsSubs : (resolved.subtitles ?? []),
          fallbackUrl: `https://vidsrc.to/embed/tv/${tmdbId}/${season}/${episode}`,
        });
        return;
      }
    } catch (videasyErr) {
      console.warn(
        `[Stream] Videasy failed for TV ${tmdbId} S${season}E${episode}:`,
        videasyErr instanceof Error ? videasyErr.message : videasyErr,
      );
    }

    console.log(`[Stream] TV ${tmdbId} S${season}E${episode} falling back to Vidsrc embed`);
    res.json({
      url: `https://vidsrc.to/embed/tv/${tmdbId}/${season}/${episode}`,
      protocol: 'embed',
      quality: 'auto',
      title: `TV ${tmdbId} S${season}E${episode}`,
      originalLanguage: null,
      subtitles: [],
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
    const safeTitle =
      title.replace(/[^a-zA-Z0-9\s\-_.]/g, '').trim() || `tv_${tmdbId}_s${season}e${episode}`;
    const manifestUrl = `${req.protocol}://${req.get('host')}/api/stream/proxy/hls/tv/${tmdbId}/${season}/${episode}`;
    streamHlsAsMp4(req, res, manifestUrl, `${safeTitle}.mp4`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] TV download error:', message);
    if (!res.headersSent) res.status(500).json({ error: message });
  }
});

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

    const protocol = best.type === 'hls' ? 'hls' : best.type === 'dash' ? 'dash' : 'mp4';
    const url =
      protocol === 'hls'
        ? `/api/stream/proxy/hls/tv/${tmdbId}/${season}/${episode}`
        : best.url;

    console.log(
      `[Stream] Play TV ${tmdbId} S${season}E${episode}: ${best.quality} ${protocol.toUpperCase()} lang=${resolved.originalLanguage || 'n/a'}`,
    );

    res.json({
      url,
      protocol,
      quality: best.quality,
      title: resolved.title,
      originalLanguage: resolved.originalLanguage ?? null,
      fallbackUrl: `https://vidsrc.to/embed/tv/${tmdbId}/${season}/${episode}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] TV play error:', message);
    res.status(500).json({ error: message });
  }
});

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
    const result = await getSubtitles({ tmdbId, mediaType, season, episode });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Subtitle error:', message);
    res.status(500).json({ error: message });
  }
});

export default router;