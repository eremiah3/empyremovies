import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getMovieManifest, getTVManifest } from './streamingService';

describe('streamingService manifest helpers', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('requests the manifest endpoint for movies', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: '/api/stream/manifest/movie/42', protocol: 'hls' }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await getMovieManifest(42);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/stream/manifest/movie/42',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result?.url).toBe('/api/stream/manifest/movie/42');
  });

  it('requests the manifest endpoint for tv episodes', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: '/api/stream/manifest/tv/7/2/3', protocol: 'hls' }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await getTVManifest(7, 2, 3);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/stream/manifest/tv/7/2/3',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result?.url).toBe('/api/stream/manifest/tv/7/2/3');
  });
});
