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
import {
  getVideasyMovieStream,
  getVideasyTVStream,
  startVideasyStream,
  formatVideasyResponse,
} from '../services/videasyCaptureService.js';
import { getSubtitles } from '../services/subtitleService.js';

const router = Router();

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

// ─── Play movie (returns stream URL) ────────────────

router.get('/play/movie/:tmdbId', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    if (isNaN(tmdbId)) {
      res.status(400).json({ error: 'Invalid TMDB ID' });
      return;
    }

    const quality = (req.query.quality as string) || '720p';
    res.json({
      url: `/api/stream/capture/videasy/movie/${tmdbId}?quality=${quality}`,
      protocol: 'mp4',
      quality,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stream] Play error:', message);
    res.status(500).json({ error: message });
  }
});

// ─── Play TV (returns stream URL) ───────────────────

router.get('/play/tv/:tmdbId/:season/:episode', async (req, res) => {
  try {
    const tmdbId = parseInt(req.params.tmdbId, 10);
    const season = parseInt(req.params.season, 10);
    const episode = parseInt(req.params.episode, 10);

    if (isNaN(tmdbId) || isNaN(season) || isNaN(episode)) {
      res.status(400).json({ error: 'Invalid parameters' });
      return;
    }

    const quality = (req.query.quality as string) || '720p';
    res.json({
      url: `/api/stream/capture/videasy/tv/${tmdbId}/${season}/${episode}?quality=${quality}`,
      protocol: 'mp4',
      quality,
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
