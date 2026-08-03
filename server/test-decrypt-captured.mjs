// Decrypt the captured encrypted sources payload offline
// Uses the exact algorithm reverse-engineered from Videasy's player chunk.
import { readFileSync, writeFileSync } from 'node:fs';

const V = (e) => { e >>>= 0; e ^= e >>> 16; e = Math.imul(e, 2246822507) >>> 0; e ^= e >>> 13; e = Math.imul(e, 3266489909) >>> 0; e ^= e >>> 16; return e >>> 0; };
const W = (e, t) => { e >>>= 0; t &= 31; return t === 0 ? e >>> 0 : ((e << t) | (e >>> (32 - t))) >>> 0; };
const H = [109, 118, 109, 49]; // "mvm1"

function fnv1a(s) { let t = 2166136261; for (let i = 0; i < s.length; i++) t = Math.imul(t ^ s.charCodeAt(i), 16777619) >>> 0; return t; }

function keyDerivation(seed, mediaId) {
  const S = new Array(61);
  let a = V(fnv1a(seed) ^ V((mediaId >>> 0) ^ 2654435769)) >>> 0;
  for (let e = 0; e < 8; e++) {
    const t = a % 61;
    a = W((a + 2654435769) >>> 0, 7 + (7 & e));
    S[t] = (a ^ V(a)) >>> 0;
    a = V((a + t) >>> 0);
  }
  return { S, acc: V(2779096485 ^ a) >>> 0 };
}

function prngStep(state, t) {
  const r = state.S, o = state.acc;
  const n = o % 61;
  const exists = n in r;
  const i = 0 - (exists ? 1 : 0);
  const l = r[n] >>> 0;
  const aVal = (l ^ Math.imul(2654435769, t + 1) >>> 0) >>> 0;
  let d = (((o ^ aVal) >>> 0) | ((o & aVal & i) >>> 0)) >>> 0;
  d = (W((d + o) >>> 0, 31 & n) ^ W(o, 31 & Math.imul(n, 7))) >>> 0;
  const newAcc = V((d + 2654435769) >>> 0);
  r[n] = newAcc >>> 0;
  state.acc = newAcc;
  return newAcc >>> 0;
}

function generateKeystream(seed, mediaId, length) {
  const state = keyDerivation(seed, mediaId);
  const out = new Uint8Array(length);
  let o = 0;
  for (let e = 0; e < length; ) {
    const t = prngStep(state, o++);
    out[e++] = t & 255;
    if (e < length) out[e++] = (t >>> 8) & 255;
    if (e < length) out[e++] = (t >>> 16) & 255;
    if (e < length) out[e++] = (t >>> 24) & 255;
  }
  return out;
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
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== H[i]) throw new Error("decrypt failed: bad seed or tampered payload");
  }
  return Buffer.from(bytes.subarray(4)).toString("utf8");
}

// Load captured data
const captured = JSON.parse(readFileSync('source-resolve-result.json', 'utf-8'));
const { seed, sourcesBody } = captured.capture;
const tmdbId = captured.tmdbId;

console.log(`Seed: ${seed}`);
console.log(`Body length: ${sourcesBody.length}`);

try {
  const decrypted = decrypt(sourcesBody, seed, tmdbId);
  console.log('\n=== DECRYPTED (first 2000 chars) ===\n');
  console.log(decrypted.slice(0, 2000));
  console.log('\n=== END ===\n');
  writeFileSync('decrypted-sources.json', decrypted);
  console.log('Wrote decrypted-sources.json');
} catch (e) {
  console.error('DECRYPT FAILED:', e.message);
  process.exit(1);
}

