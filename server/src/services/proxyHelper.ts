/**
 * Proxy Helper
 *
 * Routes API requests through a US proxy service so geo-restricted
 * services (Tubi, Pluto, Crackle) work from any server location.
 *
 * Only the small JSON API calls go through the proxy — video segments
 * come directly from CDNs which are usually not geo-blocked.
 *
 * Supported providers (free tiers, no credit card required):
 *   - ScrapingAnt:  https://scrapingant.com  (10,000 req/month free)
 *   - ScraperAPI:   https://scraperapi.com   (1,000 req/month free)
 *   - ScrapingBee:  https://scrapingbee.com  (1,000 req/month free)
 *
 * Configure in server/.env:
 *   PROXY_API_KEY=your_key_here
 *   PROXY_PROVIDER=scrapingant | scraperapi | scrapingbee
 */

import { env } from '../config.js';

// ─── Types ────────────────────────────────────────────────

export interface ProxyFetchOptions {
  timeoutMs?: number;
  /** Headers to forward to the TARGET URL (not the proxy itself). */
  headers?: Record<string, string>;
  /** If true, return the raw text body instead of parsing as JSON. */
  rawText?: boolean;
  /** Number of retry attempts on transient failures (5xx, timeouts). Default: 2 */
  retries?: number;
  /** If true, fall back to a direct fetch when the proxy returns 5xx. Default: true */
  fallbackToDirect?: boolean;
}

// ─── Provider Configs ─────────────────────────────────────

interface ProviderConfig {
  /** Build the proxy URL for a target URL, forwarding custom headers to the target. */
  buildUrl: (targetUrl: string, apiKey: string, targetHeaders: Record<string, string>) => string;
  /** Extract the response body from the proxy response. */
  extractBody: (data: unknown) => unknown;
}

const PROVIDERS: Record<string, ProviderConfig> = {
  scrapingant: {
    buildUrl: (targetUrl, apiKey, targetHeaders) => {
      const params = new URLSearchParams({
        url: targetUrl,
        'x-api-key': apiKey,
      });
      // ScrapingAnt forwards headers to the target via the `headers` query param.
      // The value must be a BASE64-encoded JSON string — ScrapingAnt's API
      // rejects URL-encoded JSON with a 500 error. Base64 avoids any
      // character-encoding issues in the query string entirely.
      if (Object.keys(targetHeaders).length > 0) {
        const json = JSON.stringify(targetHeaders);
        const b64 = Buffer.from(json, 'utf-8').toString('base64');
        params.set('headers', b64);
      }
      return `https://api.scrapingant.com/v2/general?${params.toString()}`;
    },
    extractBody: (data) => data,
  },
  scraperapi: {
    buildUrl: (targetUrl, apiKey, targetHeaders) => {
      const params = new URLSearchParams({
        api_key: apiKey,
        url: targetUrl,
      });
      // ScraperAPI forwards headers to the target via the `headers` query param
      if (Object.keys(targetHeaders).length > 0) {
        params.set('headers', JSON.stringify(targetHeaders));
      }
      return `https://api.scraperapi.com?${params.toString()}`;
    },
    extractBody: (data) => data,
  },
  scrapingbee: {
    buildUrl: (targetUrl, apiKey, targetHeaders) => {
      const params = new URLSearchParams({
        api_key: apiKey,
        url: targetUrl,
      });
      // ScrapingBee forwards headers to the target via the `forward_headers` param
      if (Object.keys(targetHeaders).length > 0) {
        params.set('forward_headers', JSON.stringify(targetHeaders));
      }
      return `https://app.scrapingbee.com/api/v1/?${params.toString()}`;
    },
    extractBody: (data) => data,
  },
};

// ─── Retry helpers ─────────────────────────────────────────

/**
 * Sleep for `ms` milliseconds.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Determine whether a status code is a transient server error that warrants
 * a retry (500, 502, 503, 504) or a rate-limit (429).
 */
function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

// ─── Public API ───────────────────────────────────────────

/**
 * Fetch a URL through the configured proxy provider.
 * If no proxy is configured, fetches directly (no proxy).
 *
 * Returns the parsed JSON body, or null on failure.
 *
 * IMPORTANT: The `headers` option is forwarded to the TARGET URL, not to the
 * proxy endpoint. The proxy endpoint itself receives Accept: wildcard-slash-star
 * so it returns the raw response body from the target (which we then parse as JSON).
 *
 * On 5xx errors from the proxy, the function retries with exponential backoff
 * and optionally falls back to a direct fetch (bypassing the proxy entirely).
 */
export async function proxyFetchJson<T = Record<string, unknown>>(
  targetUrl: string,
  options: ProxyFetchOptions = {},
): Promise<T | null> {
  const { timeoutMs = 5_000, headers = {}, retries = 2, fallbackToDirect = true } = options;
  const apiKey = env.PROXY_API_KEY;
  const provider = env.PROXY_PROVIDER;

  // No proxy configured — fetch directly.
  if (!apiKey || !provider || !PROVIDERS[provider]) {
    return directFetchJson<T>(targetUrl, timeoutMs, headers);
  }

  // Proxy configured — route through the provider with retry + fallback.
  const config = PROVIDERS[provider];
  const proxyUrl = config.buildUrl(targetUrl, apiKey, headers);

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Proxy fetch timeout')), timeoutMs);

    try {
      const response = await fetch(proxyUrl, {
        headers: { Accept: '*/*' },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (response.ok) {
        // Detect HTML responses (e.g. Tubi/Pluto returning their website
        // instead of JSON when the API endpoint is wrong or geo-blocked).
        const contentType = response.headers.get('content-type') ?? '';
        if (contentType.includes('text/html') || contentType.includes('text/plain')) {
          const body = await response.text();
          if (body.trimStart().startsWith('<!DOCTYPE') || body.trimStart().startsWith('<html')) {
            console.warn(
              `[Proxy] ${provider} returned HTML instead of JSON for ${targetUrl} — ` +
              `the API endpoint may be wrong, geo-blocked, or requires auth. ` +
              `Response starts with: ${body.slice(0, 80).replace(/\s+/g, ' ')}`,
            );
            return null;
          }
          // Some APIs return JSON with text/plain content-type — try parsing anyway.
          try {
            return JSON.parse(body) as T;
          } catch {
            console.warn(`[Proxy] ${provider} returned non-JSON body for ${targetUrl}`);
            return null;
          }
        }
        const data = (await response.json()) as unknown;
        return config.extractBody(data) as T;
      }

      // Log the response body for debugging 5xx errors.
      if (isRetryableStatus(response.status)) {
        let errorBody = '';
        try {
          errorBody = await response.text();
        } catch { /* ignore */ }
        console.warn(
          `[Proxy] ${provider} returned ${response.status} (attempt ${attempt + 1}/${retries + 1})`,
          errorBody ? `body: ${errorBody.slice(0, 200)}` : '',
        );

        if (attempt < retries) {
          const backoff = Math.min(1000 * 2 ** attempt, 5000);
          await sleep(backoff);
          continue;
        }
      } else {
        console.warn(`[Proxy] ${provider} returned ${response.status}`);
      }

      // If we've exhausted retries and the error is retryable, try direct fetch.
      if (fallbackToDirect) {
        console.warn(`[Proxy] Falling back to direct fetch for ${targetUrl}`);
        return directFetchJson<T>(targetUrl, timeoutMs, headers);
      }

      return null;
    } catch (err) {
      clearTimeout(timer);
      const message = (err as Error)?.message ?? err;
      console.warn(`[Proxy] ${provider} fetch error (attempt ${attempt + 1}/${retries + 1}):`, message);

      if (attempt < retries) {
        const backoff = Math.min(1000 * 2 ** attempt, 5000);
        await sleep(backoff);
        continue;
      }

      // On final failure, try direct fetch as a last resort.
      if (fallbackToDirect) {
        console.warn(`[Proxy] Falling back to direct fetch for ${targetUrl}`);
        return directFetchJson<T>(targetUrl, timeoutMs, headers);
      }

      return null;
    }
  }

  return null;
}

/**
 * Fetch a URL through the proxy and return the raw text body.
 * Used for HLS playlist verification and HTML responses.
 *
 * IMPORTANT: The `headers` option is forwarded to the TARGET URL, not to the
 * proxy endpoint. The proxy endpoint itself receives Accept: wildcard-slash-star.
 *
 * On 5xx errors from the proxy, the function retries with exponential backoff
 * and optionally falls back to a direct fetch.
 */
export async function proxyFetchText(
  targetUrl: string,
  options: ProxyFetchOptions = {},
): Promise<string | null> {
  const { timeoutMs = 5_000, headers = {}, retries = 2, fallbackToDirect = true } = options;
  const apiKey = env.PROXY_API_KEY;
  const provider = env.PROXY_PROVIDER;

  if (!apiKey || !provider || !PROVIDERS[provider]) {
    return directFetchText(targetUrl, timeoutMs, headers);
  }

  const config = PROVIDERS[provider];
  const proxyUrl = config.buildUrl(targetUrl, apiKey, headers);

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Proxy fetch timeout')), timeoutMs);

    try {
      const response = await fetch(proxyUrl, {
        headers: { Accept: '*/*' },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (response.ok) {
        return await response.text();
      }

      if (isRetryableStatus(response.status)) {
        let errorBody = '';
        try {
          errorBody = await response.text();
        } catch { /* ignore */ }
        console.warn(
          `[Proxy] ${provider} returned ${response.status} (attempt ${attempt + 1}/${retries + 1})`,
          errorBody ? `body: ${errorBody.slice(0, 200)}` : '',
        );

        if (attempt < retries) {
          const backoff = Math.min(1000 * 2 ** attempt, 5000);
          await sleep(backoff);
          continue;
        }
      } else {
        console.warn(`[Proxy] ${provider} returned ${response.status}`);
      }

      if (fallbackToDirect) {
        console.warn(`[Proxy] Falling back to direct fetch for ${targetUrl}`);
        return directFetchText(targetUrl, timeoutMs, headers);
      }

      return null;
    } catch (err) {
      clearTimeout(timer);
      const message = (err as Error)?.message ?? err;
      console.warn(`[Proxy] ${provider} text fetch error (attempt ${attempt + 1}/${retries + 1}):`, message);

      if (attempt < retries) {
        const backoff = Math.min(1000 * 2 ** attempt, 5000);
        await sleep(backoff);
        continue;
      }

      if (fallbackToDirect) {
        console.warn(`[Proxy] Falling back to direct fetch for ${targetUrl}`);
        return directFetchText(targetUrl, timeoutMs, headers);
      }

      return null;
    }
  }

  return null;
}

// ─── Direct fetch helpers (no proxy) ──────────────────────

/**
 * Fetch a URL directly (no proxy) and parse as JSON.
 * Detects HTML error pages (e.g. from Tubi/Pluto when they return
 * their website instead of JSON) and returns null with a clear warning.
 */
async function directFetchJson<T>(
  targetUrl: string,
  timeoutMs: number,
  headers: Record<string, string>,
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Direct fetch timeout')), timeoutMs);
  try {
    const response = await fetch(targetUrl, {
      headers: { Accept: 'application/json', ...headers },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) {
      console.warn(`[Proxy] Direct fetch returned ${response.status} for ${targetUrl}`);
      return null;
    }

    // Detect HTML responses (e.g. Tubi/Pluto returning their website
    // instead of JSON when the API endpoint is wrong or geo-blocked).
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('text/html') || contentType.includes('text/plain')) {
      const body = await response.text();
      if (body.trimStart().startsWith('<!DOCTYPE') || body.trimStart().startsWith('<html')) {
        console.warn(
          `[Proxy] Direct fetch returned HTML instead of JSON for ${targetUrl} — ` +
          `the API endpoint may be wrong, geo-blocked, or requires auth. ` +
          `Response starts with: ${body.slice(0, 80).replace(/\s+/g, ' ')}`,
        );
        return null;
      }
      // Some APIs return JSON with text/plain content-type — try parsing anyway.
      try {
        return JSON.parse(body) as T;
      } catch {
        console.warn(`[Proxy] Direct fetch returned non-JSON body for ${targetUrl}`);
        return null;
      }
    }

    return (await response.json()) as T;
  } catch (err) {
    clearTimeout(timer);
    console.warn('[Proxy] Direct fetch failed:', (err as Error)?.message ?? err);
    return null;
  }
}

/**
 * Fetch a URL directly (no proxy) and return the raw text body.
 */
async function directFetchText(
  targetUrl: string,
  timeoutMs: number,
  headers: Record<string, string>,
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Direct fetch timeout')), timeoutMs);
  try {
    const response = await fetch(targetUrl, {
      headers: { Accept: '*/*', ...headers },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) {
      console.warn(`[Proxy] Direct fetch returned ${response.status} for ${targetUrl}`);
      return null;
    }
    return await response.text();
  } catch (err) {
    clearTimeout(timer);
    console.warn('[Proxy] Direct text fetch failed:', (err as Error)?.message ?? err);
    return null;
  }
}
