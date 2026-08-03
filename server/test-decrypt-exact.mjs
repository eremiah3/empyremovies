// Exact decryption algorithm extracted from Videasy player chunk 8351
// Tests against the captured seed + sources body from source-resolve-result.json
import { readFileSync } from 'node:fs';

// === Exact port of the obfuscated algorithm ===
const f = [1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580];
const h = [109,118,109,49]; // "mvm1"
const b = (e) => (e*(e+1)&1) === 0;
const I = (e) => (e*(e+1)&1) === 1;
const v = (e) => { e >>>= 0; e ^= e >>> 16; e = Math.imul(e, 2246822507) >>> 0; e ^= e >>> 13; e = Math.imul(e, 3266489909) >>> 0; e ^= e >>> 16; return e >>> 0; };
const w = (e, t) => { e >>>= 0; t &= 31; return t === 0 ? e >>> 0 : ((e << t) | (e >>> (32 - t))) >>> 0; };

// Keystream generator (analysis function)
function generateKeystream(seed, mediaId, len) {
  // Key derivation:
  let sArr = new Array(61);
  let a;
  // keyDerivation(seed, mediaId):
  // I(seed.length) => odd seed length? For our seed length is 22 (even) so false -> RC4 branch
  if (I(seed.length)) {
    // RC4 branch: S table 256
    // (we can skip because seeds should be even-length per sample)
    sArr = (() => {
      let t = Array(256);
      for (let i = 0; i < 256; i++) t[i] = i;
      let s = 0;
      for (let i = 0; i < 256; i++) {
        s = (s + t[i] + seed.charCodeAt(i % seed.length)) & 255;
        let r = t[i];
        t[i] = t[s];
        t[s] = r;
      }
      return t;
    })();
    let acc = 1732584193;
    for (let i = 0; i < seed.length; i++) {
      acc = w((acc ^ Math.imul(seed.charCodeAt(i), f[15 & i])) >>> 0, 5);
    }
    a = v(acc);
  } else {
    // Standard: murmur-like table
    a = v(fnv1a(seed) ^ v((mediaId >>> 0) ^ 2654435769)) >>> 0;
    for (let e = 0; e < 8; e++) {
      if (b(e)) {
        let t = a % 61;
        a = w((a + 2654435769) >>> 0, 7 + (7 & e));
        sArr[t] = ((a ^ v(a)) >>> 0);
        a = v((a + t) >>> 0);
      } else {
        sArr[e] = f[15 & e];
      }
    }
    a = v((2779096485 ^ a) >>> 0);
  }

  // PRNG step
  const out = new Uint8Array(len);
  let o = 0;
  for (let e = 0; e < len;) {
    // prngStep(state, o++)
    const state = sArr, acc = a;
    const n = acc % 61;
    const exists = n in state;
    const zero = 0 - (exists ? 1 : 0);
    const l = state[n] >>> 0;
    const aVal = (l ^ Math.imul(2654435769, o + 1) >>> 0) >>> 0;
    let d = ((acc ^ aVal) | (acc & aVal & zero)) >>> 0;
    d = (w((d + acc) >>> 0, 31 & n) ^ w(acc, 31 & Math.imul(n, 7))) >>> 0;
    a = v((d + 2654435769) >>> 0);
    state[n] = a >>> 0;
    o++;
    out[e++] = a & 255;
    if (e < len) out[e++] = (a >>> 8) & 255;
    if (e < len) out[e++] = (a >>> 16) & 255;
    if (e < len) out[e++] = (a >>> 24) & 255;
  }
  return out;
}

function fnv1a(s) {
  let t = 2166136261;
  for (let i = 0; i < s.length; i++) t = Math.imul(t ^ s.charCodeAt(i), 16777619) >>> 0;
  return v(t); // minified code wraps result in fmix32 (v)
}

function base64urlDecode(str) {
  let t = str.replace(/-/g, "+").replace(/_/g, "/");
  t = t.padEnd(4 * Math.ceil(t.length / 4), "=");
  return new Uint8Array(Buffer.from(t, "base64"));
}

function decrypt(payload, seed, mediaId) {
  const bytes = base64urlDecode(payload);
  const ks = generateKeystream(seed, mediaId, bytes.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= ks[i];
  for (let i = 0; i < h.length; i++) {
    if (bytes[i] !== h[i]) throw new Error("decrypt failed: bad seed or tampered payload");
  }
  return Buffer.from(bytes.subarray(h.length)).toString("utf8");
}

// === Test with captured data ===
const captured = JSON.parse(readFileSync('source-resolve-result.json', 'utf-8'));
const { seed, sourcesBody } = captured.capture;
const tmdbId = captured.tmdbId;

console.log(`Seed: ${seed} (len=${seed.length}, odd=${I(seed.length)})`);
console.log(`Body length: ${sourcesBody.length}`);

try {
  const decrypted = decrypt(sourcesBody, seed, tmdbId);
  console.log('\n=== DECRYPTED ===\n');
  console.log(decrypted);
  console.log('\n=== END ===\n');
} catch (e) {
  console.error('DECRYPT FAILED:', e.message);
  process.exit(1);
}

