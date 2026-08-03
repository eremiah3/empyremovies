// Intercept the page's own sources-with-title request/response via CDP.
// The Videasy page already does seed+sources+decrypt internally when you click play.
// We capture the DECRYPTED response and the media segment URL.
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = 'https://player.videasy.to/movie/550';

setTimeout(() => process.exit(2), 90_000);

const browser = await puppeteer.launch({
  executablePath: CHROME_PATH,
  headless: 'new',
  args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-gpu','--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-blink-features=AutomationControlled'],
  defaultViewport: { width: 1280, height: 800 },
});

const page = await browser.newPage();
await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

// Collect requests/responses
const requests = [];
page.on('request', (req) => {
  const u = req.url();
  if (u.includes('sources-with-title') || u.includes('/seed') || u.includes('m3u8') || u.includes('.ts') || u.includes('master')) {
    requests.push({ type: 'request', url: u, method: req.method(), headers: req.headers() });
  }
});
page.on('response', async (res) => {
  const u = res.url();
  if (u.includes('sources-with-title') || u.includes('/seed')) {
    let body = '';
    try { body = await res.text(); } catch {}
    requests.push({ type: 'response', url: u, status: res.status(), body: body.slice(0, 5000) });
  }
});

console.log('[1] goto');
try { await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 30_000 }); } catch (e) { console.log('goto warn:', e.message); }
await new Promise((r) => setTimeout(r, 6000));

console.log('[2] finding play button');
let clicked = false;
try {
  clicked = await page.evaluate(() => {
    const btns = document.querySelectorAll('button');
    for (const btn of btns) {
      if (btn.className && btn.className.includes && btn.className.includes('w-10 h-10 sm:w-12')) {
        btn.click();
        return true;
      }
    }
    return false;
  });
} catch (e) { console.log('click err:', e.message); }
console.log('clicked:', clicked);

// Wait for network activity
await new Promise((r) => setTimeout(r, 20_000));

console.log('[3] captured', requests.length, 'relevant requests');
for (const r of requests) {
  if (r.type === 'request') console.log('REQ:', r.method, r.url);
  else console.log('RES:', r.status, r.url, '| body:', r.body.slice(0, 400));
}

writeFileSync('intercept-result.json', JSON.stringify(requests, null, 2));
try { await browser.close(); } catch {}
console.log('[DONE]');
process.exit(0);

