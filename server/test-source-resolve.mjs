// Robust source resolver: uses headless Chrome (passes Cloudflare), then fetches
// seed + encrypted sources INSIDE the page context (page.evaluate) so we reuse
// the browser's Cloudflare cookies. No response-event text() hanging.
import puppeteer from 'puppeteer-core';
import { writeFileSync, readFileSync } from 'node:fs';

const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIDEASY = process.env.TEST_URL || 'https://player.videasy.to/movie/550';
const TMDB_ID = 550; // Fight Club
const OUT = 'source-resolve-result.json';

const result = { url: VIDEASY, tmdbId: TMDB_ID };

// Hard global timeout
setTimeout(() => {
  try { writeFileSync(OUT, JSON.stringify({ ...result, error: 'global-timeout' }, null, 2)); } catch {}
  console.log('[FATAL] global timeout');
  process.exit(2);
}, 55_000);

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

// Step 1: navigate to establish CF cookies
console.log(`[1] Navigating to ${VIDEASY}`);
try {
  await page.goto(VIDEASY, { waitUntil: 'domcontentloaded', timeout: 25_000 });
} catch (e) {
  console.log(`[WARN] goto: ${e.message}`);
}
await new Promise((r) => setTimeout(r, 5000));

// Step 2: fetch seed + sources inside the page
console.log('[2] Fetching seed + sources via page.evaluate');
try {
  const data = await page.evaluate(async (tmdbId) => {
    const seedRes = await fetch(`https://api.speedracelight.com/seed?mediaId=${tmdbId}`);
    const seedStatus = seedRes.status;
    const seedData = await seedRes.json();
    const seed = seedData.seed;

    // Params observed in the real player request
    const url =
      `https://api.speedracelight.com/cdn/sources-with-title?` +
      `title=Fight%2520Club&mediaType=movie&year=1999&episodeId=1&seasonId=1` +
      `&tmdbId=${tmdbId}&imdbId=tt0137523&enc=2&seed=${encodeURIComponent(seed)}`;

    const srcRes = await fetch(url);
    const sourcesBody = await srcRes.text();
    return {
      seedStatus,
      seed,
      sourcesStatus: srcRes.status,
      sourcesBody,
      sourcesUrl: url,
    };
  }, TMDB_ID);

  result.capture = data;
  console.log(`[2] seed=${data.seed}, sourcesStatus=${data.sourcesStatus}, bodyLen=${data.sourcesBody?.length}`);
} catch (e) {
  result.error = `evaluate: ${e.message}`;
  console.log(`[2] FAILED: ${e.message}`);
}

try { await browser.close(); } catch {}

writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`[DONE] wrote ${OUT}`);
process.exit(0);

