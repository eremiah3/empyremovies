// Enhanced DOM/interaction probe: dumps the player UI state, clicks buttons,
// and captures the real media URL (m3u8/mp4). Writes everything to JSON.
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = process.env.TEST_URL || 'https://player.videasy.to/movie/550';
const OUT = 'dom-click-result.json';

const result = { url: VIDEASY, mediaUrls: [], actions: [], buttons: [], iframes: [], videos: [], bodyText: '' };

setTimeout(() => {
  try { writeFileSync(OUT, JSON.stringify(result, null, 2)); } catch {}
  console.log('[FATAL] timeout');
  process.exit(2);
}, 90_000);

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

page.on('response', (res) => {
  const url = res.url();
  const ct = res.headers()['content-type'] || '';
  if (/mpegurl|mp4|webm|vnd\.apple/i.test(ct) || /\.(m3u8|mp4|webm)(\?|$)/.test(url)) {
    if (!url.includes('.js') && !url.includes('.css') && !result.mediaUrls.includes(url)) {
      result.mediaUrls.push(url);
      console.log(`[MEDIA] ${url.slice(0, 200)}`);
    }
  }
});

console.log('[1] goto');
try {
  await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 30_000 });
} catch (e) { result.actions.push('goto-error: ' + e.message); }
await new Promise((r) => setTimeout(r, 8000));

async function dump(name) {
  const d = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button')).map((b) => ({
      text: (b.innerText || '').trim().slice(0, 40),
      cls: (b.className || '').toString().slice(0, 60),
      visible: !!(b.offsetParent),
    }));
    const iframes = Array.from(document.querySelectorAll('iframe')).map((f) => f.src);
    const videos = Array.from(document.querySelectorAll('video')).map((v) => ({
      src: v.currentSrc || v.src,
      readyState: v.readyState,
    }));
    return { buttons: buttons.slice(0, 40), iframes, videos, body: document.body.innerText.slice(0, 400) };
  });
  result.actions.push(name);
  result.buttons = d.buttons;
  result.iframes = d.iframes;
  result.videos = d.videos;
  result.bodyText = d.body;
  return d;
}

await dump('initial');
console.log('[2] buttons:', result.buttons.map((b) => b.text).join(' | '));

// Try clicking every visible button up to 12 times with waits
for (let round = 0; round < 12; round++) {
  const d = await dump(`round-${round}`);
  const candidates = d.buttons.filter((b) => b.visible && b.text);
  if (!candidates.length) break;
  const btn = candidates[0];
  try {
    const els = await page.$$('button');
    for (const el of els) {
      const t = await el.evaluate((e) => (e.innerText || '').trim()).catch(() => '');
      if (t === btn.text) {
        await el.click().catch(() => {});
        result.actions.push(`clicked: ${btn.text}`);
        console.log(`[CLICK] ${btn.text}`);
        break;
      }
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 3000));
  if (result.mediaUrls.length || result.videos.some((v) => v.readyState > 0)) break;
}

await new Promise((r) => setTimeout(r, 5000));
await dump('final');

writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`[DONE] media=${result.mediaUrls.length} videos=` + JSON.stringify(result.videos));
process.exit(0);

