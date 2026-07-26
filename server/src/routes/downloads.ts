
import { Router } from 'express';
import { discoverVideoSources, captureAndDownload } from '../services/videasyDownloadService.js';
import { getMovieDownloadLinks, getTVDownloadLinks } from '../services/downloader.js';

const router = Router();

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
    const result = await discoverVideoSources('movie', tmdbId);

    const title = (req.query.title as string) || `movie_${tmdbId}`;
    const safeTitle = title.replace(/[^a-zA-Z0-9\s\-_]/g, '').trim() || `movie_${tmdbId}`;

    const links = result.options.map((opt, idx) => ({
      id: `source_${idx}`,
      quality: opt.quality,
      format: 'mp4',
      filename: `${safeTitle}_${opt.quality}.mp4`,
      size: opt.estimatedSize,
      url: `/api/downloads/proxy/${encodeURIComponent(Buffer.from(opt.embedUrl).toString('base64url'))}?quality=${opt.quality}&filename=${encodeURIComponent(`${safeTitle}_${opt.quality}.mp4`)}`,
    }));

    res.json({ status: 'completed', source: 'capture', results: links });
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
    const result = await discoverVideoSources('tv', tmdbId, season, episode);

    const title = `tv_${tmdbId}_s${season}e${episode}`;

    const links = result.options.map((opt, idx) => ({
      id: `source_${idx}`,
      quality: opt.quality,
      format: 'mp4',
      filename: `${title}_${opt.quality}.mp4`,
      size: opt.estimatedSize,
      url: `/api/downloads/proxy/${encodeURIComponent(Buffer.from(opt.embedUrl).toString('base64url'))}?quality=${opt.quality}&filename=${encodeURIComponent(`${title}_${opt.quality}.mp4`)}`,
    }));

    res.json({ status: 'completed', source: 'capture', results: links });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Downloads] Discover TV error:', message);
    res.status(500).json({ error: message });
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
    await captureAndDownload(req, res, videoUrl, quality, safeFilename);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Downloads] Proxy error:', message);
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
});

export default router;
