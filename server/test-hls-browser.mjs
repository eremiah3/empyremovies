// Test whether the decrypted HLS master playlist is accessible from a real browser
// context (with Cloudflare cookies) and whether segment URLs require auth/cookies.
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = 'https://player.videasy.to/movie/550';

// Decrypted sources from test-decrypt-exact.mjs
const HLS = 'https://moon.ironwallnet.net/vd/OXN3d0w5Q1pyVGNmVFNmZFpLeERhQTo0VTdCeWtXM2Q2UEJyb2M5bm91UnhB/master.m3u8';

setTimeout(() => process.exit(2), 45_000);

const browser = await puppeteer.launch({
  executablePath: CHROME_PATH,
  headless: 'new',
  args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-gpu','--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-blink-features=AutomationControlled'],
  defaultViewport: { width: 1280, height: 800 },
});

const page = await browser.newPage();
await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

console.log('[1] goto videasy to get cookies');
try { await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 25_000 }); } catch (e) {}
await new Promise((r) => setTimeout(r, 4000));

console.log('[2] fetch HLS master in-page');
try {
  const result = await page.evaluate(async (url) => {
    const res = await fetch(url, { cache: 'no-store', credentials: 'include' });
    const text = await res.text();
    return { status: res.status, type: res.headers.get('content-type'), body: text.slice(0, 2000) };
  }, HLS);
  console.log('status:', result.status, 'type:', result.type);
  console.log('body preview:', result.body);
} catch (e) {
  console.log('fetch error:', e.message);
}

try { await browser.close(); } catch {}
console.log('[DONE]');
process.exit(0);

