// Debug round 2: test fetching a segment through the local proxy manually,
// and print FFmpeg's full stderr to see why it rejects the first segment.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';

const API = 'https://api.speedracelight.com';
const TMDB_ID = 550;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const REFERER = 'https://player.videasy.to/';
const h = { 'User-Agent': UA, Referer: REFERER, 'Accept-Language': 'en-US,en;q=0.9' };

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

console.log('[1] resolve real sources');
const seedRes = await fetch(`${API}/seed?mediaId=${TMDB_ID}`, { headers: h });
const seedData = await seedRes.json();
const params = new URLSearchParams({
  title: 'Fight Club', mediaType: 'movie', year: '1999', episodeId: '1', seasonId: '1',
  tmdbId: String(TMDB_ID), imdbId: 'tt0137523', enc: '2', seed: seedData.seed,
});
const srcRes = await fetch(`${API}/cdn/sources-with-title?${params}`, { headers: h });
const srcBody = await srcRes.text();
const decrypted = JSON.parse(decrypt(srcBody, seedData.seed, TMDB_ID));
const hlsUrl = decrypted.sources.find((s) => s.quality === '720p')?.url || decrypted.sources[0].url;

const plRes = await fetch(hlsUrl, { headers: h });
const playlist = await plRes.text();
const base = new URL(hlsUrl);
const basePath = base.pathname.substring(0, base.pathname.lastIndexOf('/') + 1);

// Rewrite playlist: keep .jpg extension? or .ts? Test both. First, use .jpg but
// through the proxy so content-type is forced to video/MP2T.
const lines = playlist.split('\n');
let firstSeg = null;
const rewritten = lines.map((line) => {
  const trimmed = line.trim();
  if (trimmed.startsWith('#') || trimmed === '') return line;
  const abs = new URL(trimmed, base.origin + basePath).href;
  if (!firstSeg) firstSeg = abs;
  const encoded = Buffer.from(abs).toString('base64url');
  return `http://localhost:9876/seg/${encoded}`;
}).join('\n');
writeFileSync('rewritten-playlist.m3u8', rewritten);
console.log('[2] rewrote playlist. first segment:', firstSeg.slice(0, 90));

// Test: fetch first segment directly to confirm bytes
const segCheck = await fetch(firstSeg, { headers: h });
const segBuf = Buffer.from(await segCheck.arrayBuffer());
console.log('[3] direct segment fetch:', segCheck.status, segBuf.length, 'bytes, first byte 0x' + segBuf[0].toString(16), '(TS sync=47)');

// local proxy
const server = http.createServer(async (req, res) => {
  const url = req.url || '';
  try {
    if (url === '/master.m3u8') {
      res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
      res.end(rewritten);
      return;
    }
    if (url.startsWith('/seg/')) {
      const encoded = url.slice(5);
      const target = Buffer.from(encoded, 'base64url').toString('utf-8');
      const segRes = await fetch(target, { headers: { 'User-Agent': UA, Referer: REFERER } });
      const buf = Buffer.from(await segRes.arrayBuffer());
      res.writeHead(200, {
        'Content-Type': 'video/MP2T',
        'Content-Length': buf.length,
        'Access-Control-Allow-Origin': '*',
      });
      res.end(buf);
      return;
    }
    res.writeHead(404); res.end('nf');
  } catch (e) {
    console.log('[PROXY-ERR]', e.message);
    res.writeHead(502); res.end(String(e.message));
  }
});
await new Promise((r) => server.listen(9876, r));
console.log('[4] proxy up');

// Verify proxy serves the segment
const proxyCheck = await fetch('http://localhost:9876/' + 'seg/' + Buffer.from(firstSeg).toString('base64url'));
const proxyBuf = Buffer.from(await proxyCheck.arrayBuffer());
console.log('[5] proxied segment:', proxyCheck.status, proxyBuf.length, 'bytes, first byte 0x' + proxyBuf[0].toString(16), '(TS sync=47)');

console.log('[6] ffmpeg via proxy');
const ff = spawn('ffmpeg', [
  '-y',
  '-headers', `Referer: ${REFERER}\r\nUser-Agent: ${UA}\r\n`,
  '-i', 'http://localhost:9876/master.m3u8',
  '-t', '10',
  '-c', 'copy',
  '-bsf:a', 'aac_adtstoasc',
  '-f', 'mp4',
  'test-proxy-download.mp4',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let err = '';
ff.stderr.on('data', (d) => { err += d.toString(); });
ff.on('close', (code) => {
  console.log('[6] ffmpeg exit:', code);
  // Print last 40 lines of stderr
  const tail = err.split('\n').filter(Boolean).slice(-40);
  tail.forEach((l) => console.log('  |', l));
  let size = 0;
  if (existsSync('test-proxy-download.mp4')) size = statSync('test-proxy-download.mp4').size;
  console.log('[6] output size:', size, 'bytes');
  server.close();
  process.exit(size > 100000 ? 0 : 1);
});
setTimeout(() => { console.log('[FATAL] timeout'); server.close(); process.exit(2); }, 120_000);

