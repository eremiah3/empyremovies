// Debug: Show XOR output first 16 bytes vs expected "mvm1" prefix.
// Tests multiple keystream interpretations to find the right one.
import { readFileSync } from 'node:fs';

const f = [1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580];
const h = [109,118,109,49];
const b = (e) => (e*(e+1)&1) === 0;
const I = (e) => (e*(e+1)&1) === 1;
const v = (e) => { e >>>= 0; e ^= e >>> 16; e = Math.imul(e, 2246822507) >>> 0; e ^= e >>> 13; e = Math.imul(e, 3266489909) >>> 0; e ^= e >>> 16; return e >>> 0; };
const w = (e, t) => { e >>>= 0; t &= 31; return t === 0 ? e >>> 0 : ((e << t) | (e >>> (32 - t))) >>> 0; };

function fnv1a(s) { let t = 2166136261; for (let i = 0; i < s.length; i++) t = Math.imul(t ^ s.charCodeAt(i), 16777619) >>> 0; return t; }

function base64urlDecode(str) {
  let t = str.replace(/-/g, "+").replace(/_/g, "/");
  t = t.padEnd(4 * Math.ceil(t.length / 4), "=");
  return new Uint8Array(Buffer.from(t, "base64"));
}

// keyDerivation — returns {S, acc}
function keyDerivation(seed, mediaId, useRc4) {
  if (useRc4) {
    throw new Error('rc4 not needed');
  }
  const S = new Array(61);
  let a = v(fnv1a(seed) ^ v((mediaId >>> 0) ^ 2654435769)) >>> 0;
  for (let e = 0; e < 8; e++) {
    if (b(e)) {
      const t = a % 61;
      a = w((a + 2654435769) >>> 0, 7 + (7 & e));
      S[t] = (a ^ v(a)) >>> 0;
      a = v((a + t) >>> 0);
    } else {
      S[e] = f[15 & e];
    }
  }
  return { S, acc: v((2779096485 ^ a)) >>> 0 };
}

// keystream generator — with prngStep
function genKeystream(seed, mediaId, len) {
  const state = keyDerivation(seed, mediaId);
  const out = new Uint8Array(len);
  let o = 0;
  const prng = (st, t) => {
    const r = st.S, acc = st.acc;
    const n = acc % 61;
    const exists = n in r;
    const i = 0 - (exists ? 1 : 0);
    const l = r[n] >>> 0;
    const aVal = (l ^ Math.imul(2654435769, t + 1) >>> 0) >>> 0;
    let d = (((acc ^ aVal) >>> 0) | ((acc & aVal & i) >>> 0)) >>> 0;
    d = (w((d + acc) >>> 0, 31 & n) ^ w(acc, 31 & Math.imul(n, 7))) >>> 0;
    const newAcc = v((d + 2654435769) >>> 0);
    r[n] = newAcc >>> 0;
    st.acc = newAcc;
    return newAcc >>> 0;
  };
  for (let e = 0; e < len;) {
    const t = prng(state, o++);
    out[e++] = t & 255;
    if (e < len) out[e++] = (t >>> 8) & 255;
    if (e < len) out[e++] = (t >>> 16) & 255;
    if (e < len) out[e++] = (t >>> 24) & 255;
  }
  return out;
}

// Read captured
const captured = JSON.parse(readFileSync('source-resolve-result.json', 'utf-8'));
const { seed, sourcesBody } = captured.capture;
const tmdbId = captured.tmdbId;
const bytes = base64urlDecode(sourcesBody);
console.log('seed:', seed, 'len:', seed.length);
console.log('payload bytes len:', bytes.length);
console.log('payload first 16 bytes:', Array.from(bytes.slice(0, 16)).map(x => x.toString(16).padStart(2, '0')).join(' '));

// Test 1: standard keyDerivation + prng
const ks = genKeystream(seed, tmdbId, bytes.length);
const xored = bytes.map((x, i) => x ^ ks[i]);
console.log('KS first 16:', Array.from(ks.slice(0, 16)).map(x => x.toString(16).padStart(2, '0')).join(' '));
console.log('XOR first 16:', Array.from(xored.slice(0, 16)).map(x => x.toString(16).padStart(2, '0')).join(' '));
console.log('XOR ASCII:', Buffer.from(xored.slice(0, 16)).toString());

// Test 2: mediaId as string
try {
  const ks2 = genKeystream(seed, String(tmdbId), bytes.length);
  const xored2 = bytes.map((x, i) => x ^ ks2[i]);
  console.log('mediaId-as-string XOR first 8:', Array.from(xored2.slice(0, 8)).map(x => x.toString(16).padStart(2, '0')).join(' '));
  console.log('ASCII:', Buffer.from(xored2.slice(0, 8)).toString());
} catch (e) {}

// Test 3: use last component after . as seed key?
try {
  const seedKey = seed.slice(seed.indexOf('.') + 1);
  const ks3 = genKeystream(seedKey, tmdbId, bytes.length);
  const xored3 = bytes.map((x, i) => x ^ ks3[i]);
  console.log('post-dot seed XOR first 8:', Array.from(xored3.slice(0, 8)).map(x => x.toString(16).padStart(2, '0')).join(' '));
  console.log('ASCII:', Buffer.from(xored3.slice(0, 8)).toString());
} catch (e) {}

// Test 4: full seed including number part only
try {
  const seedKey4 = seed.split('.')[0];
  const ks4 = genKeystream(seedKey4, tmdbId, bytes.length);
  const xored4 = bytes.map((x, i) => x ^ ks4[i]);
  console.log('pre-dot seed XOR first 8:', Array.from(xored4.slice(0, 8)).map(x => x.toString(16).padStart(2, '0')).join(' '));
  console.log('ASCII:', Buffer.from(xored4.slice(0, 8)).toString());
} catch (e) {}

