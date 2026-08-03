// Proof-of-concept v2: Load Videasy page, auto-click play, and intercept real video source URL.

import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = process.env.TEST_URL || 'https://player.videasy.to/movie/550'; // Fight Club

const mediaUrls = new Map();
const apiCalls = [];

const browser = await puppeteer.launch({
  executablePath: CHROME_PATH,
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--window-size=1280,800',
    '--autoplay-policy=no-user-gesture-required',
    '--mute-audio',
  ],
  defaultViewport: { width: 1280, height: 800 },
});

const page = await browser.newPage();
await page.setUserAgent(
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
);

page.on('console', (msg) => {
  const t = msg.text();
  if (t.includes('source') || t.includes('player') || t.includes('hls') || t.includes('video')) {
    console.log(`[PAGE] ${t.slice(0, 200)}`);
  }
});

page.on('response', async (res) => {
  const url = res.url();
  try {
    const ct = (res.headers()['content-type'] || '');
    const isMedia =
      ct.includes('mpegurl') || ct.includes('mp4') || ct.includes('webm') ||
      ct.includes('application/vnd.apple') || ct.includes('x-mpegurl') ||
      /\.(m3u8|mp4|webm)(\?|$)/.test(url);
    if (isMedia && !url.includes('.js') && !url.includes('.css') && !url.includes('favicon') && !mediaUrls.has(url)) {
      mediaUrls.set(url, ct);
      console.log(`[MEDIA] ct=${ct || 'n/a'} -> ${url.slice(0, 200)}`);
    }
  } catch {}

  if (url.includes('speedracelight.com') || url.includes('api/')) {
    try {
      const txt = await res.text();
      apiCalls.push({ status: res.status(), url: url.slice(0, 160), len: txt.length, body: txt.slice(0, 200) });
      console.log(`[API] ${res.status()} ${url.slice(0, 140)} len=${txt.length}`);
    } catch {}
  }
});

console.log(`[TEST] Navigating to ${VIDEASY}...`);
try {
  await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 60_000 });
} catch (e) {
  console.log(`[WARN] goto: ${e.message}`);
}

await new Promise((r) => setTimeout(r, 8_000));

async function tryClick(selectors, label) {
  for (const sel of selectors) {
    try {
      const el = await page.$(sel);
      if (el) {
        await el.click().catch(() => {});
        console.log(`[CLICK] ${label}: ${sel}`);
        return true;
      }
    } catch {}
  }
  return false;
}

// Try to click "Play now", play buttons, server picker, etc.
const clickAttempts = [
  ['button:has-text("Play now")', 'play now'],
  ['[class*="play"] button', 'play btn'],
  ['button[class*="play"]', 'play class'],
  ['[data-testid*="play"]', 'play data'],
  ['button:has-text("▶")', 'play icon'],
  ['button:has-text("Play")', 'play text'],
  ['[class*="server"] button', 'server btn'],
  ['button:has-text("Server")', 'server text'],
  ['button:has-text("Finding best server")', 'finding'],
  ['button:has-text("Continue")', 'continue'],
];

for (let i = 0; i < 3; i++) {
  for (const [sel, label] of clickAttempts) {
    await tryClick([sel], label);
    await new Promise((r) => setTimeout(r, 2500));
  }
}

// Screenshot to see state
try {
  await page.screenshot({ path: 'videasy-state.png', fullPage: false });
  console.log('[SHOT] saved videasy-state.png');
} catch {}

await new Promise((r) => setTimeout(r, 10_000));

const videoInfo = await page.evaluate(() => {
  const vids = Array.from(document.querySelectorAll('video'));
  return {
    count: vids.length,
    vids: vids.map((v) => ({
      src: v.currentSrc || v.src || null,
      readyState: v.readyState,
      duration: v.duration,
    })),
    iframes: Array.from(document.querySelectorAll('iframe')).map((f) => f.src),
  };
});
console.log('[DOM video]', JSON.stringify(videoInfo, null, 2));

// Check the page body text to understand state
const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 500));
console.log('[BODY]', JSON.stringify(bodyText.slice(0, 300)));

console.log('\n[SUMMARY] media URLs captured:', mediaUrls.size);
for (const [url] of mediaUrls.entries()) {
  console.log(`  - ${url.slice(0, 200)}`);
}
console.log('[SUMMARY] API calls:', apiCalls.length);

async function finish() {
  await browser.close();
  process.exit(0);
}

let probed = false;
for (const [url, ct] of mediaUrls.entries()) {
  if (probed) break;
  if (/\.(m3u8|mp4|webm)(\?|$)/.test(url) && !url.includes('videasy.to')) {
    probed = true;
    console.log('\n[FFMPEG-PROBE] probing', url.slice(0, 160));
    const ff = spawn('ffmpeg', ['-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0', '-i', url, '-t', '5', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err += d.toString(); });
    ff.on('close', (code) => {
      const hasVideo = err.includes('Video:') && !err.includes('Video: none');
      console.log(`[FFMPEG-PROBE] exit=${code} hasVideo=${hasVideo}`);
      if (hasVideo) {
        const v = err.match(/Video:.*/)?.[0]?.slice(0, 120);
        console.log(`[FFMPEG-PROBE] ${v}`);
      } else {
        console.log('[FFMPEG-PROBE] last stderr:', err.slice(-500));
      }
      finish();
    });
  }
}

setTimeout(() => { if (!probed) { console.log('No probed URL (finished).'); finish(); } }, 3000);

