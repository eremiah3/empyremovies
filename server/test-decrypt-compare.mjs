// Compare request param formats for Videasy sources decryption
const API = 'https://api.speedracelight.com';
const META = 'https://db.speedracelight.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const REF = 'https://player.videasy.to/';
const h = { 'User-Agent': UA, Referer: REF, Accept: 'application/json' };

// ── Decrypt (from videasySourceService) ──
const F = [1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580];
const PREFIX = [109, 118, 109, 49];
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
function genKeystream(seed, mediaId, len) {
  const st = keyDerivation(seed, mediaId);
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
    r[n] = na >>> 0; st.acc = na;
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
  for (let i = 0; i < PREFIX.length; i++) if (bytes[i] !== PREFIX[i]) throw new Error('bad prefix at byte ' + i);
  return Buffer.from(bytes.subarray(PREFIX.length)).toString('utf8');
}

const TMDB = 550;
const seedRes = await fetch(`${API}/seed?mediaId=${TMDB}`, { headers: h });
const seedData = await seedRes.json();
const seed = seedData.seed;
console.log('[0] seed len =', seed.length);

// ── Variant A: test-proxy-hls3.mjs exact params (lowercase movie, hardcoded title/year) ──
const variants = [
  { name: 'A: lowercase movie, title=Fight Club, year=1999', params: { title: 'Fight Club', mediaType: 'movie', year: '1999', episodeId: '1', seasonId: '1', tmdbId: String(TMDB), imdbId: 'tt0137523', enc: '2', seed } },
  { name: 'B: capitalized Movie, title=Fight Club, year=1999', params: { title: 'Fight Club', mediaType: 'Movie', year: '1999', episodeId: '1', seasonId: '1', tmdbId: String(TMDB), imdbId: 'tt0137523', enc: '2', seed } },
  { name: 'C: lowercase movie, no title/year', params: { title: '', mediaType: 'movie', year: '', episodeId: '1', seasonId: '1', tmdbId: String(TMDB), imdbId: '', enc: '2', seed } },
];

for (const v of variants) {
  try {
    const qs = new URLSearchParams(v.params).toString();
    const res = await fetch(`${API}/cdn/sources-with-title?${qs}`, { headers: h });
    const body = await res.text();
    console.log(`\n[${v.name}] status=${res.status} len=${body.length}`);
    if (body.length < 40) { console.log('  raw:', body.slice(0, 120)); continue; }
    try {
      const dec = decrypt(body, seed, TMDB);
      console.log('  DECRYPT OK!');
      const json = JSON.parse(dec);
      const sources = json.sources || [];
      console.log('  sources:', sources.length, sources.map(s => `${s.quality}@${s.type ?? '?'}`).join(', '));
      if (sources.length) console.log('  first url:', sources[0].url.slice(0, 120));
    } catch (e) {
      console.log('  DECRYPT FAIL:', e.message);
    }
  } catch (e) {
    console.log(`\n[${v.name}] FETCH ERR:`, e.message);
  }
}
process.exit(0);

