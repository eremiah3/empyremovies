// Test script: Reverse-engineer Videasy's real video source API
// Replicates the decryption logic found in Videasy's player chunk.

const V = (e) => { e >>>= 0; e ^= e >>> 16; e = Math.imul(e, 2246822507) >>> 0; e ^= e >>> 13; e = Math.imul(e, 3266489909) >>> 0; e ^= e >>> 16; return e >>> 0; };
const W = (e, t) => { e >>>= 0; t &= 31; return t === 0 ? e >>> 0 : ((e << t) | (e >>> (32 - t))) >>> 0; };
const F = [1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580];
const H = [109,118,109,49]; // "mvm1"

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

function xorSum(str) {
  return str.split("").map((c) => c.charCodeAt(0)).reduce((a, b) => a ^ b, 0);
}

function computeHash(tmdbId) {
  const key1 = "8c465aa8af6cbfd4c1f91bf0c8d678ba";
  const key2 = "d486ae1ce6fdbe63b60bd1704541fcf0";
  const input = String(tmdbId) + key2;
  const sum = xorSum(key1);
  return input.split("").map((c) => {
    const byte = (c.charCodeAt(0) ^ sum) & 0xff;
    return ("0" + byte.toString(16)).substr(-2);
  }).join("");
}

const API = "https://api.speedracelight.com";
const tmdbId = 550; // Fight Club

async function fetchSources(params) {
  const hash = computeHash(tmdbId);
  console.log("hash:", hash);

  const seedRes = await fetch(`${API}/seed?mediaId=${tmdbId}`, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
  });
  const seedData = await seedRes.json();
  console.log("seed response:", JSON.stringify(seedData).slice(0, 200));
  const seed = seedData.seed;
  if (!seed) throw new Error("No seed returned");

  const url = `${API}/vsrc/sources-with-title?${params}&enc=2&seed=${encodeURIComponent(seed)}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      "Referer": "https://player.videasy.net/",
    },
  });
  const text = await res.text();
  console.log("sources response status:", res.status, "len:", text.length);
  if (!res.ok) {
    console.log("raw:", text.slice(0, 300));
    return;
  }
  const decrypted = decrypt(text, seed, tmdbId);
  console.log("decrypted:", decrypted.slice(0, 1200));
  return JSON.parse(decrypted);
}

// Try with full params
const params = new URLSearchParams({
  title: encodeURIComponent("Fight Club"),
  mediaType: "movie",
  year: "1999",
  totalSeasons: "",
  episodeId: "",
  seasonId: "",
  tmdbId: String(tmdbId),
  imdbId: "tt0137523",
});

fetchSources(params.toString()).then(() => {
  console.log("DONE");
}).catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});

