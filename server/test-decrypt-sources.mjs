// Validation: Capture full /seed and /cdn/sources-with-title bodies via headless Chrome
// (which passes Cloudflare), then decrypt the sources payload server-side.
//
// This validates the full pipeline: real browser passes bot protection -> we get
// the seed -> fetch encrypted sources -> decrypt -> real video source URL.
//
// Robustness notes:
//  - res.text() on media/stream responses can hang forever, so we only read text
//    for JSON/text content types AND wrap it in a 4s timeout.
//  - A hard global timeout force-exits deterministically (never stalls CI/terminal).

import puppeteer from 'puppeteer-core';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = process.env.TEST_URL || 'https://player.videasy.to/movie/550'; // Fight Club

// Hard global timeout — always exit
const GLOBAL_TIMEOUT_MS = 60_000;
setTimeout(() => {
  console.log('[FATAL] global timeout reached — force exiting');
  process.exit(2);
}, GLOBAL_TIMEOUT_MS);

const seedBodies = [];
const sourcesBodies = [];

const browser = await puppeteer.launch({
  executablePath: CHROME_PATH,
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--window-size=1280,800',
    '--autoplay-policy=no-user-gesture-required',
    '--mute-audio',
    '--disable-features=IsolateOrigins,site-per-process',
  ],
  defaultViewport: { width: 1280, height: 800 },
});

const page = await browser.newPage();
await page.setUserAgent(
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
);

async function safeText(res) {
  const ct = res.headers()['content-type'] || '';
  if (!/json|text|javascript/i.test(ct)) return null;
  try {
    return await Promise.race([
      res.text(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('text-timeout')), 4000)),
    ]);
  } catch {
    return null;
  }
}

page.on('response', async (res) => {
  const url = res.url();
  try {
    if (url.includes('/seed?mediaId=')) {
      const txt = await safeText(res);
      if (txt !== null) {
        seedBodies.push({ status: res.status(), url, body: txt });
        console.log(`[SEED] ${res.status()} len=${txt.length} -> ${txt.slice(0, 160)}`);
      }
    }
    if (url.includes('sources-with-title')) {
      const txt = await safeText(res);
      if (txt !== null) {
        sourcesBodies.push({ status: res.status(), url, body: txt });
        console.log(`[SOURCES] ${res.status()} len=${txt.length} url=${url.slice(0, 180)}`);
        console.log(`[SOURCES BODY] ${txt.slice(0, 400)}`);
      }
    }
  } catch {}
});

console.log(`[TEST] Navigating to ${VIDEASY}...`);
try {
  await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 25_000 });
} catch (e) {
  console.log(`[WARN] goto: ${e.message}`);
}

// Fixed wait for API calls to fire (do NOT rely on networkidle — infinite streams)
await new Promise((r) => setTimeout(r, 10_000));

console.log(`\n[SUMMARY] seedBodies=${seedBodies.length} sourcesBodies=${sourcesBodies.length}`);

// ─── Decryption logic (from reverse-engineered player chunk) ───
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
  for (let e = 0; e < length;) {
    const t = prngStep(state, o++);
    out[e++] = t & 255;
    if (e < length) out[e++] = (t >>> 8) & 255;
    if (e < length) out[e++] = (t >>> 16) & 255;
    if (e < length) out[e++] = (t >>> 24) & 255;
  }
  return out;
}

function base64urlDecode(str) {
  let t = str.replace(/-/g, '+').replace(/_/g, '/');
  t = t.padEnd(4 * Math.ceil(t.length / 4), '=');
  return new Uint8Array(Buffer.from(t, 'base64'));
}

function decrypt(payload, seed, mediaId) {
  const bytes = base64urlDecode(payload);
  const ks = generateKeystream(seed, mediaId, bytes.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= ks[i];
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== H[i]) throw new Error('decrypt failed: bad seed or tampered payload');
  }
  return Buffer.from(bytes.subarray(4)).toString('utf8');
}

// ─── Try to decrypt captured sources ───
let seed = null;
if (seedBodies.length > 0) {
  try {
    const parsed = JSON.parse(seedBodies[0].body);
    seed = parsed.seed || parsed.data?.seed || parsed.key || null;
    console.log('[DECRYPT] seed parsed:', seed);
  } catch (e) {
    console.log('[DECRYPT] seed raw body:', seedBodies[0].body);
  }
}

if (seed && sourcesBodies.length > 0) {
  for (const s of sourcesBodies) {
    try {
      const decrypted = decrypt(s.body, seed, 550);
      console.log('\n[DECRYPTED]', decrypted.slice(0, 2000));
      try {
        const parsed = JSON.parse(decrypted);
        console.log('\n[PARSED]', JSON.stringify(parsed, null, 2).slice(0, 3000));
      } catch {
        console.log('[PARSED] not valid JSON');
      }
    } catch (e) {
      console.log('[DECRYPT] FAILED:', e.message);
    }
  }
} else {
  console.log('[DECRYPT] Cannot decrypt - missing seed or sources body.');
}

// Force-exit: never wait on browser.close() (response handlers may be pending)
console.log('[DONE]');
process.exit(0);

