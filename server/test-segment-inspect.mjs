// Inspect the HLS playlist and segment format to determine if segments are
// plain TS (masked .jpg extension) or encrypted.
const API = 'https://api.speedracelight.com';
const TMDB_ID = 550;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const REFERER = 'https://player.videasy.to/';
const h = { 'User-Agent': UA, Referer: REFERER, 'Accept-Language': 'en-US,en;q=0.9' };

// --- decryption algorithm from test-full-node.mjs ---
const f = [1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580];
const prefix = [109,118,109,49];
const b = (e) => (e*(e+1)&1) === 0;
const v = (e) => { e >>>= 0; e ^= e >>> 16; e = Math.imul(e, 2246822507) >>> 0; e ^= e >>> 13; e = Math.imul(e, 3266489909) >>> 0; e ^= e >>> 16; return e >>> 0; };
const w = (e, t) => { e >>>= 0; t &= 31; return t === 0 ? e >>> 0 : ((e << t) | (e >>> (32 - t))) >>> 0; };
const fnv1a = (s) => { let t = 2166136261; for (let i = 0; i < s.length; i++) t = Math.imul(t ^ s.charCodeAt(i), 16777619) >>> 0; return v(t); };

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
  for (let e = 0; e < len;) {
    const r = st.S, acc = st.acc;
    const n = acc % 61;
    const exists = n in r;
    const i = 0 - (exists ? 1 : 0);
    const l = r[n] >>> 0;
    const aVal = (l ^ Math.imul(2654435769, o + 1) >>> 0) >>> 0;
    let d = (((acc ^ aVal) >>> 0) | ((acc & aVal & i) >>> 0)) >>> 0;
    d = (w((d + acc) >>> 0, 31 & n) ^ w(acc, 31 & Math.imul(n, 7))) >>> 0;
    const na = v((d + 2654435769) >>> 0);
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

function b64u(str) {
  const t = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(4 * Math.ceil(str.length / 4), '=');
  return new Uint8Array(Buffer.from(t, 'base64'));
}

function decrypt(payload, seed, mediaId) {
  const bytes = b64u(payload);
  const ks = genKeystream(seed, mediaId, bytes.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= ks[i];
  for (let i = 0; i < prefix.length; i++) if (bytes[i] !== prefix[i]) throw new Error('bad prefix');
  return Buffer.from(bytes.subarray(prefix.length)).toString('utf8');
}

// --- main ---
console.log('[1] fetch seed');
const seedRes = await fetch(`${API}/seed?mediaId=${TMDB_ID}`, { headers: h });
const seedData = await seedRes.json();
console.log('  seed:', seedData.seed, 'ttl:', seedData.ttlMs);

console.log('[2] fetch sources');
const params = new URLSearchParams({
  title: 'Fight Club', mediaType: 'movie', year: '1999', episodeId: '1', seasonId: '1',
  tmdbId: String(TMDB_ID), imdbId: 'tt0137523', enc: '2', seed: seedData.seed,
});
const srcRes = await fetch(`${API}/cdn/sources-with-title?${params}`, { headers: h });
const srcBody = await srcRes.text();
const decrypted = JSON.parse(decrypt(srcBody, seedData.seed, TMDB_ID));
console.log('  sources:', decrypted.sources.map(s => `${s.quality}:${s.url.slice(0, 60)}...`).join('\n            '));

// pick 720p
const hlsUrl = decrypted.sources.find(s => s.quality === '720p')?.url || decrypted.sources[0].url;
console.log('[3] fetch 720p playlist:', hlsUrl);
const plRes = await fetch(hlsUrl, { headers: h });
const playlist = await plRes.text();
console.log('  content-type:', plRes.headers.get('content-type'));
console.log('  status:', plRes.status);
console.log('  --- playlist ---');
console.log(playlist.slice(0, 1500));
console.log('  --- end ---');

// Extract a segment URL
const segLine = playlist.split('\n').find((l) => l.trim() && !l.trim().startsWith('#'));
if (!segLine) { console.log('NO SEGMENT FOUND'); process.exit(0); }
const segUrl = new URL(segLine.trim(), hlsUrl).href;
console.log('[4] fetch segment:', segUrl);
const segRes = await fetch(segUrl, { headers: h });
const buf = Buffer.from(await segRes.arrayBuffer());
console.log('  status:', segRes.status, 'size:', buf.length, 'content-type:', segRes.headers.get('content-type'));
console.log('  first 16 bytes hex:', buf.slice(0, 16).toString('hex'));
console.log('  first 16 ascii:', buf.slice(0, 16).toString('latin1'));
// TS sync byte is 0x47
console.log('  isPlainTS (starts 0x47):', buf[0] === 0x47);
// Check for typical image headers
console.log('  isJPEG (starts FFD8):', buf[0] === 0xff && buf[1] === 0xd8);
console.log('  isPNG (starts 89504E47):', buf.slice(0,4).toString('hex') === '89504e47');
process.exit(0);

