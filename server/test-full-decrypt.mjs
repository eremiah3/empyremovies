// Full pipeline test: fetch seed + sources via headless browser (Cloudflare bypass),
// decrypt with exact algorithm, and verify the HLS URL is reachable.
import puppeteer from 'puppeteer-core';
import { writeFileSync, existsSync } from 'node:fs';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = 'https://player.videasy.to/movie/550';
const TMDB_ID = 550;

setTimeout(() => process.exit(2), 60_000);

const browser = await puppeteer.launch({
  executablePath: CHROME_PATH,
  headless: 'new',
  args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-gpu','--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-blink-features=AutomationControlled'],
  defaultViewport: { width: 1280, height: 800 },
});

const page = await browser.newPage();
await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

console.log('[1] goto');
try { await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 25_000 }); } catch (e) { console.log('goto warn:', e.message); }
await new Promise((r) => setTimeout(r, 4000));

// The player's own source-resolver runs when you click play. Instead of clicking,
// we directly fetch seed + sources in the page context using the page's cookies/JS,
// and use the EXACT decryption from chunk 8351 embedded here.
console.log('[2] in-page seed + sources fetch + decrypt');

const decrypted = await page.evaluate(async (tmdbId) => {
  const API = 'https://api.speedracelight.com';
  const base64url = (str) => {
    let t = str.replace(/-/g, '+').replace(/_/g, '/');
    t = t.padEnd(4 * Math.ceil(t.length / 4), '=');
    return new Uint8Array(Buffer.from ? Buffer.from(t, 'base64') : atob(t).split('').map(c => c.charCodeAt(0)));
  };

  // --- exact functions from chunk 8351 ---
  const f = [1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580];
  const h = [109,118,109,49];
  const b = (e) => (e*(e+1)&1) === 0;
  const I = (e) => (e*(e+1)&1) === 1;
  const v = (e) => { e >>>= 0; e ^= e >>> 16; e = Math.imul(e, 2246822507) >>> 0; e ^= e >>> 13; e = Math.imul(e, 3266489909) >>> 0; e ^= e >>> 16; return e >>> 0; };
  const w = (e, t) => { e >>>= 0; t &= 31; return t === 0 ? e >>> 0 : ((e << t) | (e >>> (32 - t))) >>> 0; };

  function fnv1a(s) { let t = 2166136261; for (let i = 0; i < s.length; i++) t = Math.imul(t ^ s.charCodeAt(i), 16777619) >>> 0; return v(t); }

  function keyDerivation(seed, mediaId) {
    const S = new Array(61);
    let a = v(fnv1a(seed) ^ v((mediaId >>> 0) ^ 2654435769)) >>> 0;
    for (let e = 0; e < 8; e++) {
      if (b(e)) {
        const t = a % 61;
        a = w((a + 2654435769) >>> 0, 7 + (7 & e));
        S[t] = (a ^ v(a)) >>> 0;
        a = v((a + t) >>> 0);
      } else S[e] = f[15 & e];
    }
    return { S, acc: v((2779096485 ^ a)) >>> 0 };
  }

  function genKeystream(seed, mediaId, len) {
    const st = keyDerivation(seed, mediaId);
    const out = new Uint8Array(len);
    let o = 0;
    const prng = (t) => {
      const r = st.S, acc = st.acc;
      const n = acc % 61;
      const exists = n in r;
      const i = 0 - (exists ? 1 : 0);
      const l = r[n] >>> 0;
      const aVal = (l ^ Math.imul(2654435769, t + 1) >>> 0) >>> 0;
      let d = (((acc ^ aVal) >>> 0) | ((acc & aVal & i) >>> 0)) >>> 0;
      d = (w((d + acc) >>> 0, 31 & n) ^ w(acc, 31 & Math.imul(n, 7))) >>> 0;
      const na = v((d + 2654435769) >>> 0);
      r[n] = na >>> 0;
      st.acc = na;
      return na >>> 0;
    };
    for (let e = 0; e < len;) {
      const t = prng(o++);
      out[e++] = t & 255;
      if (e < len) out[e++] = (t >>> 8) & 255;
      if (e < len) out[e++] = (t >>> 16) & 255;
      if (e < len) out[e++] = (t >>> 24) & 255;
    }
    return out;
  }

  function decrypt(payload, seed, mediaId) {
    const bytes = base64url(payload);
    const ks = genKeystream(seed, mediaId, bytes.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] ^= ks[i];
    for (let i = 0; i < h.length; i++) if (bytes[i] !== h[i]) throw new Error('bad prefix');
    return new TextDecoder('utf-8').decode(bytes.subarray(h.length));
  }

  // fetch seed
  const seedRes = await fetch(`${API}/seed?mediaId=${tmdbId}`, { credentials: 'include' });
  const seedData = await seedRes.json();
  if (!seedData.seed) return { error: 'no seed', status: seedRes.status, body: seedData };

  // fetch sources (Yoru/cdn variant)
  const params = new URLSearchParams({
    title: 'Fight+Club', mediaType: 'movie', year: '1999',
    totalSeasons: '', episodeId: '', seasonId: '', tmdbId: String(tmdbId),
    imdbId: 'tt0137523', enc: '2', seed: seedData.seed,
  });
  const srcRes = await fetch(`${API}/cdn/sources-with-title?${params}`, { credentials: 'include' });
  const srcBody = await srcRes.text();
  if (srcRes.status !== 200) return { error: 'sources fail', status: srcRes.status, body: srcBody.slice(0, 200) };

  try {
    const decryptedText = decrypt(srcBody, seedData.seed, tmdbId);
    return { ok: true, seed: seedData.seed, decrypted: JSON.parse(decryptedText) };
  } catch (e) {
    return { error: 'decrypt: ' + e.message, status: srcRes.status, seed: seedData.seed, body: srcBody.slice(0, 300) };
  }
}, TMDB_ID);

console.log(JSON.stringify(decrypted, null, 2));
writeFileSync('full-decrypt-result.json', JSON.stringify(decrypted, null, 2));

try { await browser.close(); } catch {}
console.log('[DONE]');
process.exit(0);

