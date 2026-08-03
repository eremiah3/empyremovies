// Comprehensive capture: intercept the player's REAL seed + sources pairing,
// save the player chunk JS, and dump everything to JSON for offline analysis.
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = process.env.TEST_URL || 'https://player.videasy.to/movie/550';
const OUT = 'capture-full.json';

const result = {
  startedAt: new Date().toISOString(),
  seedRequests: [],
  sourcesRequests: [],
  chunks: [],
  error: null,
};

setTimeout(() => {
  try { writeFileSync(OUT, JSON.stringify(result, null, 2)); } catch {}
  console.log('[FATAL] global timeout');
  process.exit(2);
}, 60_000);

async function safeText(res) {
  const ct = res.headers()['content-type'] || '';
  if (!/json|text|javascript/i.test(ct)) return null;
  try {
    return await Promise.race([
      res.text(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('to')), 3500)),
    ]);
  } catch {
    return null;
  }
}

const browser = await puppeteer.launch({
  executablePath: CHROME_PATH,
  headless: 'new',
  args: [
    '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
    '--disable-gpu', '--window-size=1280,800', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--disable-blink-features=AutomationControlled',
  ],
  defaultViewport: { width: 1280, height: 800 },
});

const page = await browser.newPage();
await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

page.on('response', async (res) => {
  const url = res.url();
  try {
    if (url.includes('/seed?mediaId=')) {
      const txt = await safeText(res);
      if (txt !== null) {
        result.seedRequests.push({ status: res.status(), url, body: txt });
        console.log(`[SEED] ${res.status()} len=${txt.length} ${txt.slice(0, 100)}`);
      }
    } else if (url.includes('sources-with-title')) {
      const txt = await safeText(res);
      if (txt !== null) {
        result.sourcesRequests.push({ status: res.status(), url, body: txt, ct: res.headers()['content-type'] || '' });
        console.log(`[SOURCES] ${res.status()} len=${txt.length} url=${url.slice(0, 160)}`);
      }
    } else if (url.includes('_next/static/chunks/')) {
      result.chunks.push(url);
    }
  } catch {}
});

console.log('[1] goto');
try {
  await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 25_000 });
} catch (e) { result.error = `goto: ${e.message}`; }

await new Promise((r) => setTimeout(r, 12_000));

// Save the player chunk JS (the one with decryption logic) via in-page fetch
try {
  const chunks = await page.evaluate(async () => {
    const scripts = Array.from(document.querySelectorAll('script[src]')).map((s) => s.src);
    const out = {};
    // Fetch the three biggest chunk candidates
    const candidates = scripts.filter((s) => /_next\/static\/chunks\/\d+/.test(s)).slice(0, 8);
    for (const src of candidates) {
      try {
        const res = await fetch(src);
        const text = await res.text();
        out[src] = text.length;
        writeChunk(src, text);
      } catch {}
    }
    return out;
  });
  result.chunksWithSizes = chunks;
} catch (e) {
  result.error = (result.error ? result.error + '; ' : '') + `chunks: ${e.message}`;
}

function writeChunk(src, text) {
  try {
    const name = src.split('/').pop();
    writeFileSync(`chunk-${name}`, text);
  } catch {}
}

result.endedAt = new Date().toISOString();
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`[DONE] seed=${result.seedRequests.length} sources=${result.sourcesRequests.length} chunks=${result.chunks.length}`);
process.exit(0);

