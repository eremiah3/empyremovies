/**
 * Videasy Source Service
 *
 * Resolves the REAL Videasy video sources (HLS playlists) by speaking
 * directly to Videasy's internal source API. This replaces the broken
 * "FFmpeg opens the JS-rendered embed page" approach which fails because
 * FFmpeg cannot execute JavaScript.
 *
 * How it works (reverse-engineered from Videasy's player bundle):
 *   1. Fetch a seed for the media:  GET {api}/seed?mediaId={tmdbId}
 *   2. Fetch encrypted sources:     GET {api}/cdn/sources-with-title?{params}&enc=2&seed={seed}
 *   3. Decrypt the payload using Videasy's custom XOR/PRNG algorithm
 *      (validated against the production webpack chunk).
 *   4. The decrypted payload contains HLS/DASH source URLs. We prefer
 *      HLS (.m3u8) since our proxy + FFmpeg + hls.js all handle it.
 *
 * IMPORTANT: Videasy serves HLS segments with .jpg-masked URLs and
 * image/jpeg content-type. FFmpeg rejects those by its segment extension
 * whitelist, so we proxy the playlist and rewrite segment URLs to .ts
 * (see /api/stream/proxy/* routes).
 */

// ─── Constants ───────────────────────────────────────────

const API_BASE = 'https://api.speedracelight.com';
const META_BASE = 'https://db.speedracelight.com';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const REFERER = 'https://player.videasy.to/';

const CACHE_TTL = 60_000; // 60s source cache (seed tokens expire)

// ─── Cache ───────────────────────────────────────────────

interface CacheEntry {
  value: ResolvedSource;
  expiresAt: number;
}

const sourceCache = new Map<string, CacheEntry>();

function getCached(key: string): ResolvedSource | null {
  const entry = sourceCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    sourceCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCache(key: string, value: ResolvedSource): void {
  sourceCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL });
  if (sourceCache.size > 100) {
    const firstKey = sourceCache.keys().next().value;
    if (firstKey) sourceCache.delete(firstKey);
  }
}

// ─── Types ───────────────────────────────────────────────

export interface VideasySource {
  url: string;
  quality: string;
  /** Lowercase extension of the URL (m3u8 / mpd / mp4 / webm) */
  type: 'hls' | 'dash' | 'mp4' | 'webm' | 'other';
}

export interface ResolvedSource {
  sources: VideasySource[];
  subtitles?: Array<{ file?: string; label?: string; kind?: string }>;
  /** Human readable title returned by the API (optional) */
  title?: string;
}

export interface ResolveOptions {
  mediaType: 'movie' | 'tv';
  tmdbId: number;
  title?: string;
  year?: string;
  season?: number;
  episode?: number;
  imdbId?: string;
}

// ─── Decryption (reverse-engineered from Videasy webpack chunk) ──

const F = [
  1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993,
  2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987,
  1925078388, 2162078206, 2614888103, 3248222580,
];
const PREFIX = [109, 118, 109, 49]; // "mvm1"

const isEven = (e: number) => (e * (e + 1) & 1) === 0;
const isOdd = (e: number) => (e * (e + 1) & 1) === 1;

function murmurFinalize(e: number): number {
  e >>>= 0;
  e ^= e >>> 16;
  e = Math.imul(e, 2246822507) >>> 0;
  e ^= e >>> 13;
  e = Math.imul(e, 3266489909) >>> 0;
  e ^= e >>> 16;
  return e >>> 0;
}

function rotl(e: number, t: number): number {
  e >>>= 0;
  t &= 31;
  return t === 0 ? e >>> 0 : ((e << t) | (e >>> (32 - t))) >>> 0;
}

function fnv1a(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  }
  return murmurFinalize(h);
}

function keyDerivation(seed: string, mediaId: number): { S: number[]; acc: number } {
  // IMPORTANT: Must be a SPARSE array (`new Array(61)`, NOT `.fill(0)`).
  // The PRNG below does `n in state` to check whether a slot is initialized.
  // In a dense `.fill(0)` array every index "exists", so the keystream is
  // corrupted and decryption fails with "bad seed or tampered payload".
  const S = new Array(61);
  let a = murmurFinalize(fnv1a(seed) ^ murmurFinalize((mediaId >>> 0) ^ 2654435769)) >>> 0;
  for (let e = 0; e < 8; e++) {
    if (isEven(e)) {
      const t = a % 61;
      a = rotl((a + 2654435769) >>> 0, 7 + (7 & e));
      S[t] = (a ^ murmurFinalize(a)) >>> 0;
      a = murmurFinalize((a + t) >>> 0);
    } else {
      S[e] = F[15 & e];
    }
  }
  return { S, acc: murmurFinalize((2779096485 ^ a)) >>> 0 };
}

function genKeystream(seed: string, mediaId: number, len: number): Uint8Array {
  const st = keyDerivation(seed, mediaId);
  const out = new Uint8Array(len);
  let o = 0;
  for (let e = 0; e < len; ) {
    const r = st.S;
    const acc = st.acc;
    const n = acc % 61;
    const exists = n in r;
    const mask = 0 - (exists ? 1 : 0);
    const l = r[n] >>> 0;
    const aVal = (l ^ Math.imul(2654435769, o + 1) >>> 0) >>> 0;
    let d = (((acc ^ aVal) >>> 0) | ((acc & aVal & mask) >>> 0)) >>> 0;
    d = (rotl((d + acc) >>> 0, 31 & n) ^ rotl(acc, 31 & Math.imul(n, 7))) >>> 0;
    const na = murmurFinalize((d + 2654435769) >>> 0);
    r[n] = na >>> 0;
    st.acc = na;
    o++;
    out[e++] = na & 255;
    if (e < len) out[e++] = (na >>> 8) & 255;
    if (e < len) out[e++] = (na >>> 16) & 255;
    if (e < len) out[e++] = (na >>> 24) & 255;
  }
  return out;
}

function base64UrlDecode(str: string): Uint8Array {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(4 * Math.ceil(normalized.length / 4), '=');
  const buf = Buffer.from(padded, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function decryptSources(payload: string, seed: string, mediaId: number): string {
  const bytes = base64UrlDecode(payload);
  const ks = genKeystream(seed, mediaId, bytes.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= ks[i];
  for (let i = 0; i < PREFIX.length; i++) {
    if (bytes[i] !== PREFIX[i]) throw new Error('decrypt failed: bad seed or tampered payload');
  }
  return Buffer.from(bytes.subarray(PREFIX.length)).toString('utf8');
}

// ─── Source URL helpers ──────────────────────────────────

function classifyUrl(url: string): VideasySource['type'] {
  const lower = url.toLowerCase();
  if (lower.includes('.m3u8')) return 'hls';
  if (lower.includes('.mpd')) return 'dash';
  if (lower.includes('.mp4')) return 'mp4';
  if (lower.includes('.webm')) return 'webm';
  return 'other';
}

// ─── API calls ───────────────────────────────────────────

async function fetchSeed(mediaId: number): Promise<string> {
  const res = await fetch(`${API_BASE}/seed?mediaId=${mediaId}`, {
    headers: {
      'User-Agent': USER_AGENT,
      Referer: REFERER,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Videasy seed request failed (${res.status})`);
  const data = (await res.json()) as { seed: string };
  if (!data.seed) throw new Error('Videasy seed request returned no seed');
  return data.seed;
}

async function fetchTitleMetadata(tmdbId: number): Promise<{ title?: string; year?: string }> {
  try {
    const res = await fetch(`${META_BASE}/title/${tmdbId}/en`, {
      headers: { 'User-Agent': USER_AGENT, Referer: REFERER, Accept: 'application/json' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return {};
    const data = (await res.json()) as {
      name?: string;
      title?: string;
      originalTitle?: string;
      year?: number;
      release_date?: string;
      first_air_date?: string;
    };
    const year = data.year
      ? String(data.year)
      : (data.release_date ?? data.first_air_date ?? '').slice(0, 4);
    return {
      title: data.title || data.name || data.originalTitle,
      year: year || undefined,
    };
  } catch {
    return {};
  }
}

// ─── Main resolver ───────────────────────────────────────

/**
 * Resolve real HLS/DASH sources for a movie or TV episode.
 * Results are cached for 60 seconds.
 */
export async function resolveVideasySources(opts: ResolveOptions): Promise<ResolvedSource> {
  const key = `${opts.mediaType}:${opts.tmdbId}:${opts.season ?? ''}:${opts.episode ?? ''}`;
  const cached = getCached(key);
  if (cached) return cached;

  const seed = await fetchSeed(opts.tmdbId);

  const meta = await fetchTitleMetadata(opts.tmdbId);
  const params = new URLSearchParams({
    title: opts.title ?? meta.title ?? (opts.mediaType === 'movie' ? `Movie ${opts.tmdbId}` : `TV ${opts.tmdbId}`),
    // Videasy expects LOWERCASE mediaType (tested: 'movie' returns the correct
    // compact 1.1KB payload; 'Movie' returns a 58KB payload that won't decrypt).
    mediaType: opts.mediaType,
    year: opts.year ?? meta.year ?? '',
    episodeId: opts.episode ? String(opts.episode) : '1',
    seasonId: opts.season ? String(opts.season) : '1',
    tmdbId: String(opts.tmdbId),
    imdbId: opts.imdbId ?? '',
    enc: '2',
    seed,
  });

  const srcRes = await fetch(`${API_BASE}/cdn/sources-with-title?${params}`, {
    headers: {
      'User-Agent': USER_AGENT,
      Referer: REFERER,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!srcRes.ok) {
    throw new Error(`Videasy sources request failed (${srcRes.status})`);
  }

  const raw = await srcRes.text();
  let decrypted: { sources?: Array<{ url?: string; quality?: string }>; subtitles?: unknown };
  try {
    decrypted = JSON.parse(decryptSources(raw, seed, opts.tmdbId));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'decrypt failed';
    throw new Error(`Videasy source decryption failed: ${msg}`);
  }

  const sources: VideasySource[] = (decrypted.sources ?? [])
    .filter((s) => s && s.url)
    .map((s) => ({
      url: s.url as string,
      quality: s.quality ?? 'auto',
      type: classifyUrl(s.url as string),
    }));

  if (sources.length === 0) {
    throw new Error('Videasy returned no playable sources for this content');
  }

  const result: ResolvedSource = {
    sources,
    subtitles: decrypted.subtitles as ResolvedSource['subtitles'],
    title: opts.title ?? meta.title,
  };
  setCache(key, result);
  return result;
}

/**
 * Pick the best HLS source (prefer highest quality HLS, then DASH, then anything).
 */
export function pickBestHls(sources: VideasySource[]): VideasySource | null {
  const hls = sources.filter((s) => s.type === 'hls');
  if (hls.length > 0) {
    // Prefer 1080p, then 720p — 2160p/4K is too heavy for most connections
    // and causes constant buffering. Fall back to highest listed quality.
    const preferred = [...hls].sort((a, b) => {
      const pa = qualityPreference(a.quality);
      const pb = qualityPreference(b.quality);
      return pb - pa;
    });
    return preferred[0];
  }
  const dash = sources.find((s) => s.type === 'dash');
  if (dash) return dash;
  return sources[0] ?? null;
}

/**
 * Rank qualities for playback preference.
 * 1080p is the sweet spot; 720p second; 4K last (too heavy to stream reliably).
 */
function qualityPreference(q: string): number {
  const n = parseInt(q, 10);
  if (Number.isNaN(n)) return 0;
  if (n >= 2100) return 1;   // 4K / 2160p — too heavy to stream reliably
  if (n >= 1800) return 2;   // 2K / 2048
  if (n >= 1000) return 100; // 1080p — preferred sweet spot
  if (n >= 700) return 90;   // 720p — good fallback
  if (n >= 500) return 70;   // 480p — acceptable SD
  if (n >= 300) return 50;   // 360p — low quality
  return 30;                 // everything else
}

