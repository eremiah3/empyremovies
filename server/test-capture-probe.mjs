// Hardened capture probe: loads the Videasy embed in headless Chrome,
// intercepts the REAL video source URL (m3u8/mp4), and writes results to a JSON file.
// Deterministic: global timeout + force exit. Never calls res.text() on media/streams.
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = process.env.TEST_URL || 'https://player.videasy.to/movie/550';
const OUT = process.env.OUT || 'capture-probe-result.json';

const result = {
  startedAt: new Date().toISOString(),
  mediaUrls: [],
  apiCalls: [],
  videoElements: [],
  iframes: [],
  bodyText: '',
  error: null,
};

setTimeout(() => {
  try {
    writeFileSync(OUT, JSON.stringify(result, null, 2));
  } catch {}
  console.log('[FATAL] global timeout — wrote partial results');
  process.exit(2);
}, 75_000);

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
    '--disable-blink-features=AutomationControlled',
  ],
  defaultViewport: { width: 1280, height: 800 },
});

const page = await browser.newPage();
await page.setUserAgent(
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
);
await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });

page.on('response', (res) => {
  const url = res.url();
  if (!url || url.includes('.js') || url.includes('.css') || url.includes('favicon') || url.includes('google')) return;
  const ct = res.headers()['content-type'] || '';
  try {
    if (/mpegurl|mp4|webm|application\/vnd\.apple/i.test(ct) || /\.(m3u8|mp4|webm)(\?|$)/.test(url)) {
      if (!result.mediaUrls.some((m) => m.url === url)) {
        result.mediaUrls.push({ url, ct, status: res.status() });
        console.log(`[MEDIA] ct=${ct} -> ${url.slice(0, 200)}`);
      }
    } else if (url.includes('speedracelight.com')) {
      if (!result.apiCalls.some((a) => a.url === url)) {
        result.apiCalls.push({ status: res.status(), url: url.slice(0, 200), ct });
        console.log(`[API] ${res.status()} ${url.slice(0, 180)}`);
      }
    }
  } catch {}
});

try {
  console.log(`[TEST] goto ${VIDEASY}`);
  await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 30_000 });
} catch (e) {
  result.error = `goto: ${e.message}`;
  console.log(`[WARN] ${result.error}`);
}

// Fixed wait for JS + Cloudflare + API calls
await new Promise((r) => setTimeout(r, 14_000));

// Try clicking common play buttons a few times
const clickSelectors = [
  'button:has-text("Play")',
  '[class*="play"] button',
  'button[class*="play"]',
  '[class*="server"] button',
  'button:has-text("▶")',
];
for (let i = 0; i < 3; i++) {
  for (const sel of clickSelectors) {
    try {
      const el = await page.$(sel);
      if (el) {
        await el.click().catch(() => {});
        console.log(`[CLICK] ${sel}`);
      }
    } catch {}
  }
  await new Promise((r) => setTimeout(r, 2500));
}

await new Promise((r) => setTimeout(r, 6000));

// Extract DOM state
try {
  result.videoElements = await page.evaluate(() =>
    Array.from(document.querySelectorAll('video')).map((v) => ({
      src: v.currentSrc || v.src || null,
      readyState: v.readyState,
      duration: v.duration || null,
    })),
  );
  result.iframes = await page.evaluate(() =>
    Array.from(document.querySelectorAll('iframe')).map((f) => f.src),
  );
  result.bodyText = (await page.evaluate(() => document.body.innerText)).slice(0, 600);
} catch (e) {
  result.error = (result.error ? result.error + '; ' : '') + `dom: ${e.message}`;
}

result.endedAt = new Date().toISOString();
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`[DONE] wrote ${OUT} — media=${result.mediaUrls.length} api=${result.apiCalls.length}`);
process.exit(0);

