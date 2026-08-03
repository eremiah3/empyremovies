// Quick test: resolve direct Videasy HLS URL and check CORS + playlist content
import { resolveVideasySources, pickBestHls } from './src/services/videasySourceService.js';

const log = (...args) => console.log('[DIRECT-HLS]', ...args);

try {
  log('Resolving sources for movie 550...');
  const resolved = await resolveVideasySources({ mediaType: 'movie', tmdbId: 550 });
  const best = pickBestHls(resolved.sources);
  if (!best) {
    log('No HLS source found');
    process.exit(1);
  }
  log('Best source:', best.quality, best.url);

  // Test 1: Direct fetch WITHOUT Origin (server-side check)
  log('Test 1: direct fetch (no Origin header)...');
  const res1 = await fetch(best.url, {
    headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://player.videasy.to/' },
    signal: AbortSignal.timeout(20_000),
  });
  log('Test 1 status:', res1.status, 'content-type:', res1.headers.get('content-type'));
  const text1 = await res1.text();
  log('Test 1 playlist first 300:', text1.substring(0, 300).replace(/\n/g, '\\n'));

  // Test 2: Fetch WITH Origin header (simulates browser CORS)
  log('Test 2: fetch with Origin header...');
  try {
    const res2 = await fetch(best.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://player.videasy.to/',
        Origin: 'http://localhost:5173',
      },
      signal: AbortSignal.timeout(20_000),
    });
    log('Test 2 status:', res2.status);
    log('Test 2 ACAO header:', res2.headers.get('access-control-allow-origin'));
    log('Test 2 content-type:', res2.headers.get('content-type'));
    const text2 = await res2.text();
    log('Test 2 playlist first 300:', text2.substring(0, 300).replace(/\n/g, '\\n'));
  } catch (e) {
    log('Test 2 failed:', e.message);
  }
} catch (e) {
  log('FATAL:', e.message);
}
process.exit(0);

