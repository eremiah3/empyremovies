// Test the RC4 branch of Videasy decryption (odd-length seeds)
const API = 'https://api.speedracelight.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const REF = 'https://player.videasy.to/';
const h = { 'User-Agent': UA, Referer: REF, Accept: 'application/json' };

const F = [1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580];
const PREFIX = [109, 118, 109, 49];

const isOdd = (e) => (e * (e + 1) & 1) === 1;
const isEven = (e) => (e * (e + 1) & 1) === 0;

function murmurFinalize(e) { e >>>= 0; e ^= e >>> 16; e = Math.imul(e, 2246822507) >>> 0; e ^= e >>> 13; e = Math.imul(e, 3266489909) >>> 0; e ^= e >>> 16; return e >>> 0; }
function rotl(e, t) { e >>>= 0; t &= 31; return t === 0 ? e >>> 0 : ((e << t) | (e >>> (32 - t))) >>> 0; }
function fnv1a(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0; return murmurFinalize(h); }

function keyDerivation(seed, mediaId) {
  const S = new Array(61).fill(0);
  let a = murmurFinalize(fnv1a(seed) ^ murmurFinalize((mediaId >>> 0) ^ 2654435769)) >>> 0;
  for (let e = 0; e < 8; e++) {
    if (isEven(e)) {
      const t = a % 61;
      a = rotl((a + 2654435769) >>> 0, 7 + (7 & e));
      S[t] = (a ^ murmurFinalize(a)) >>> 0;
      a = murmurFinalize((a + t) >>> 0);
    } else { S[e] = F[15 & e]; }
  }
  return { S, acc: murmurFinalize((2779096485 ^ a)) >>> 0 };
}

function keyDerivationRC4(seed, mediaId) {
  // RC4 branch (odd-length seeds)
  const t = new Array(256);
  for (let i = 0; i < 256; i++) t[i] = i;
  let s = 0;
  for (let i = 0; i < 256; i++) {
    s = (s + t[i] + seed.charCodeAt(i % seed.length)) & 255;
    const r = t[i];
    t[i] = t[s];
    t[s] = r;
  }
  let acc = 1732584193;
  for (let i = 0; i < seed.length; i++) {
    acc = rotl((acc ^ Math.imul(seed.charCodeAt(i), F[15 & i])) >>> 0, 5);
  }
  const a = murmurFinalize(acc);
  return { S: t, acc: a };
}

function genKeystream(seed, mediaId, len) {
  const odd = isOdd(seed.length);
  const st = odd ? keyDerivationRC4(seed, mediaId) : keyDerivation(seed, mediaId);
  const out = new Uint8Array(len);
  let o = 0;
  for (let e = 0; e < len; ) {
    const r = st.S, acc = st.acc;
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

function b64d(str) { const n = str.replace(/-/g, '+').replace(/_/g, '/'); const p = n.padEnd(4 * Math.ceil(n.length / 4), '='); const buf = Buffer.from(p, 'base64'); return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength); }
function decrypt(payload, seed, mediaId) {
  const bytes = b64d(payload);
  const ks = genKeystream(seed, mediaId, bytes.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= ks[i];
  for (let i = 0; i < PREFIX.length; i++) if (bytes[i] !== PREFIX[i]) throw new Error('bad prefix at byte ' + i + ' got ' + bytes[i]);
  return Buffer.from(bytes.subarray(PREFIX.length)).toString('utf8');
}

const TMDB = 550;
const seedRes = await fetch(`${API}/seed?mediaId=${TMDB}`, { headers: h });
const seedData = await seedRes.json();
const seed = seedData.seed;
console.log('[0] seed len =', seed.length, 'odd =', isOdd(seed.length));

// Use capitalized Movie variant (the one that returned the 58KB payload)
const params = new URLSearchParams({ title: 'Fight Club', mediaType: 'Movie', year: '1999', episodeId: '1', seasonId: '1', tmdbId: String(TMDB), imdbId: 'tt0137523', enc: '2', seed });
const res = await fetch(`${API}/cdn/sources-with-title?${params}`, { headers: h });
const body = await res.text();
console.log('[1] status =', res.status, 'len =', body.length);

try {
  const dec = decrypt(body, seed, TMDB);
  console.log('[2] DECRYPT OK, len =', dec.length);
  const json = JSON.parse(dec);
  const sources = json.sources || [];
  console.log('[3] sources count =', sources.length);
  for (const s of sources.slice(0, 10)) {
    console.log('   quality:', s.quality, 'type:', (s.type || 'hls'), 'url:', String(s.url || '').slice(0, 100));
  }
  if (json.subtitles) console.log('[4] subtitles:', Array.isArray(json.subtitles) ? json.subtitles.length : typeof json.subtitles);
} catch (e) {
  console.log('[2] DECRYPT FAIL:', e.message);
}
process.exit(0);

