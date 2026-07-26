/**
 * Media Proxy Service
 *
 * Proxies streaming video through our server to avoid CORS restrictions
 * and to keep external streaming URLs hidden from end users.
 *
 * Supports:
 *   - HLS (m3u8 playlists with .ts segments)
 *   - DASH (mpd manifests)
 *   - Direct MP4/WebM files
 *   - Range requests for seeking
 */


import { Readable } from 'node:stream';
import type { Request, Response } from 'express';

// ─── Constants ───────────────────────────────────────────

const SEGMENT_TIMEOUT_MS = 30_000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ─── Fetch Helper ─────────────────────────────────────────

async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  retries = 2,
): Promise<globalThis.Response> {
  const defaultHeaders: Record<string, string> = {
    'User-Agent': USER_AGENT,
    'Referer': 'https://etmovies.app/',
    'Origin': 'https://etmovies.app/',
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
  };

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), SEGMENT_TIMEOUT_MS);

      const response = await fetch(url, {
        ...options,
        headers: {
          ...defaultHeaders,
          ...(options.headers as Record<string, string>),
        },
        signal: controller.signal,
        redirect: 'follow',
      });

      clearTimeout(timeout);

      if (!response.ok && attempt < retries) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }

      return response;
    } catch (err) {
      if (attempt >= retries) throw err;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }

  throw new Error('Max retries exceeded');
}

// ─── HLS Playlist Handler ────────────────────────────────

/**
 * For HLS streams, we need to rewrite the playlist URLs to go through
 * our proxy so segment requests also get proxied (avoiding CORS).
 */
async function proxyHLSPlaylist(
  playlistUrl: string,
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const response = await fetchWithRetry(playlistUrl, {
      headers: {
        'Accept': 'application/vnd.apple.mpegurl, */*',
        'Range': (req.headers as Record<string, string>).range || '',
      },
    });

    const contentType = response.headers.get('content-type') || 'application/vnd.apple.mpegurl';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    const contentLength = response.headers.get('content-length');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const text = await response.text();

    // Rewrite .ts and .m3u8 URLs to go through our proxy
    const baseUrl = new URL(playlistUrl);
    const lines = text.split('\n');
    const rewritten = lines.map((line: string) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('#') || trimmed === '') return line;

      try {
        const absoluteUrl = new URL(trimmed, baseUrl.origin + baseUrl.pathname.substring(0, baseUrl.pathname.lastIndexOf('/') + 1)).href;
        const encodedUrl = Buffer.from(absoluteUrl).toString('base64url');
        const protocol = trimmed.endsWith('.m3u8') ? 'hls' : 'ts';
        return `/api/stream/proxy/${protocol}/${encodedUrl}`;
      } catch {
        return line;
      }
    }).join('\n');

    res.send(rewritten);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[MediaProxy] HLS proxy error:', message);
    if (!res.headersSent) {
      res.status(502).json({ error: `Failed to proxy HLS stream: ${message}` });
    }
  }
}

// ─── Segment Proxy ────────────────────────────────────────

async function proxySegment(
  url: string,
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const headers: Record<string, string> = {};
    const reqHeaders = req.headers as Record<string, string>;
    if (reqHeaders.range) {
      headers['Range'] = reqHeaders.range;
    }

    const response = await fetchWithRetry(url, { headers });

    const contentType = response.headers.get('content-type') || 'video/MP2T';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Accept-Ranges', 'bytes');

    const contentLength = response.headers.get('content-length');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const contentRange = response.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
      res.status(206);
    }

    const body = response.body;
    if (body) {
      const readable = Readable.fromWeb(body as import('stream/web').ReadableStream);
      readable.pipe(res);
      readable.on('error', () => {
        if (!res.headersSent) res.end();
      });
    } else {
      res.end();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[MediaProxy] Segment proxy error:', message);
    if (!res.headersSent) {
      res.status(502).json({ error: `Failed to proxy segment: ${message}` });
    }
  }
}

// ─── Main Proxy Handler ──────────────────────────────────

export async function proxyStream(
  req: Request,
  res: Response,
  url: string,
  protocol: string,
): Promise<void> {
  let decodedUrl = url;
  try {
    if (!url.includes('.')) {
      decodedUrl = Buffer.from(url, 'base64url').toString('utf-8');
    }
  } catch {
    decodedUrl = url;
  }

  try {
    new URL(decodedUrl);
  } catch {
    res.status(400).json({ error: 'Invalid URL' });
    return;
  }

  switch (protocol) {
    case 'hls':
      return proxyHLSPlaylist(decodedUrl, req, res);
    case 'ts':
    case 'dash':
    case 'mp4':
    case 'webm':
      return proxySegment(decodedUrl, req, res);
    default:
      res.status(400).json({ error: `Unsupported protocol: ${protocol}` });
  }
}

/**
 * Direct streaming proxy for downloading files.
 */
export async function proxyDirectDownload(
  url: string,
  req: Request,
  res: Response,
  filename?: string,
): Promise<void> {
  try {
    const headers: Record<string, string> = {};
    const reqHeaders = req.headers as Record<string, string>;
    if (reqHeaders.range) {
      headers['Range'] = reqHeaders.range;
    }

    const response = await fetchWithRetry(url, { headers });

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Accept-Ranges', 'bytes');

    const contentType = response.headers.get('content-type') || 'video/mp4';
    res.setHeader('Content-Type', contentType);

    if (filename) {
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
    }

    const contentLength = response.headers.get('content-length');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const contentRange = response.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
      res.status(206);
    }

    const body = response.body;
    if (body) {
      const readable = Readable.fromWeb(body as import('stream/web').ReadableStream);
      readable.pipe(res);
      readable.on('error', () => {
        if (!res.headersSent) res.end();
      });
    } else {
      res.end();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[MediaProxy] Download proxy error:', message);
    if (!res.headersSent) {
      res.status(502).json({ error: `Failed to proxy download: ${message}` });
    }
  }
}

