// Fetch the player's decryption chunk (8351) and the lazy-loaded player chunk (6476)
// through headless Chrome's page context (reuses Cloudflare cookies, no CORS).
// Saves them as files for offline analysis.
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = 'https://player.videasy.to/movie/550';

const CHUNK_URLS = [
  'https://player.videasy.to/_next/static/chunks/8351-131ca8e739b0751c.js',
  'https://player.videasy.to/_next/static/chunks/6476.e3d888e42bfb72c3.js',
  'https://player.videasy.to/_next/static/chunks/pages/movie/%5B...params%5D-af452351ddafbdfb.js',
];

setTimeout(() => process.exit(2), 55_000);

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

console.log('[1] goto');
try {
  await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 25_000 });
} catch (e) { console.log('goto warn:', e.message); }
await new Promise((r) => setTimeout(r, 5000));

console.log('[2] fetching chunks in-page');
try {
  const chunks = await page.evaluate(async (urls) => {
    const out = {};
    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        const text = await res.text();
        out[url] = { status: res.status, len: text.length, text };
      } catch (e) {
        out[url] = { error: e.message };
      }
    }
    return out;
  }, CHUNK_URLS);

  for (const [url, data] of Object.entries(chunks)) {
    if (data.text) {
      const name = url.split('/').pop().replace(/[%\\.]/g, '_');
      writeFileSync(`chunk_${name}`, data.text);
      console.log(`[OK] ${url} len=${data.len} -> chunk_${name}`);
    } else {
      console.log(`[ERR] ${url} ${data.status || data.error || ''}`);
    }
  }
} catch (e) {
  console.log('[2] failed:', e.message);
}

try { await browser.close(); } catch {}
console.log('[DONE]');
process.exit(0);

