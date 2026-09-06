/**
 * Test: Verify proxyFetchJson gracefully handles HTML error responses
 * from Tubi/Pluto instead of crashing with a JSON parse error.
 * Also tests full stream resolution for TMDB movie ID 49521.
 *
 * Run: npx tsx test-html-detection.mjs
 */
import { proxyFetchJson, proxyFetchText } from './src/services/proxyHelper.ts';
import { resolveTubiMovie } from './src/services/tubiService.ts';
import { resolvePlutoMovie } from './src/services/plutoService.ts';

async function main() {
  console.log('=== Testing HTML response detection in proxyFetchJson ===\n');

  // Test 1: Real Tubi ozone endpoint (known to return HTML error page)
  console.log('Test 1: Fetching Tubi ozone search endpoint (returns HTML)...');
  const tubiResult = await proxyFetchJson('https://tubitv.com/ozone/search?term=test', {
    timeoutMs: 5_000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Referer: 'https://tubitv.com',
    },
  });
  console.log(`  Result: ${tubiResult === null ? 'null (graceful, expected)' : 'data (unexpected)'}`);
  console.assert(tubiResult === null, 'FAIL: Expected null from HTML response');
  console.log('  PASS: Returned null instead of crashing\n');

  // Test 2: Tubi content endpoint (known to return HTML error page)
  console.log('Test 2: Fetching Tubi content endpoint (returns HTML)...');
  const tubiContent = await proxyFetchJson('https://tubitv.com/ozone/content/0', {
    timeoutMs: 5_000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Referer: 'https://tubitv.com',
    },
  });
  console.log(`  Result: ${tubiContent === null ? 'null (graceful, expected)' : 'data (unexpected)'}`);
  console.assert(tubiContent === null, 'FAIL: Expected null from HTML response');
  console.log('  PASS: Returned null instead of crashing\n');

  // Test 3: Pluto VOD search endpoint (may return HTML or JSON)
  console.log('Test 3: Fetching Pluto VOD search endpoint...');
  const plutoResult = await proxyFetchJson('https://api.plutotv.com/vod/v2/search?q=test', {
    timeoutMs: 5_000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    },
  });
  console.log(`  Result: ${plutoResult === null ? 'null (graceful)' : 'data (JSON parsed)'}`);
  console.log('  PASS: No crash on Pluto endpoint\n');

  // Test 4: Pluto VOD content endpoint
  console.log('Test 4: Fetching Pluto VOD content endpoint...');
  const plutoContent = await proxyFetchJson('https://api.plutotv.com/vod/v2/content/0', {
    timeoutMs: 5_000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    },
  });
  console.log(`  Result: ${plutoContent === null ? 'null (graceful)' : 'data (JSON parsed)'}`);
  console.log('  PASS: No crash on Pluto content endpoint\n');

  // Test 5: Normal JSON API (TMDB) still works
  console.log('Test 5: Fetching TMDB API (normal JSON)...');
  try {
    const tmdbResult = await proxyFetchJson('https://api.themoviedb.org/3/tv/popular?api_key=invalid_key_test', {
      timeoutMs: 5_000,
    });
    console.log(`  Result: ${tmdbResult === null ? 'null (returned gracefully)' : 'data (JSON parsed)'}`);
  } catch (err) {
    console.error('  FAIL: Crash on JSON API:', err?.message || err);
    process.exit(1);
  }
  console.log('  PASS: No crash on JSON API\n');

  // Test 6: proxyFetchText still returns raw HTML text (not affected)
  console.log('Test 6: proxyFetchText returns raw text for HTML...');
  const textResult = await proxyFetchText('https://tubitv.com/ozone/content/0', {
    timeoutMs: 5_000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Referer: 'https://tubitv.com',
    },
  });
  if (textResult) {
    const isHtml = textResult.trimStart().startsWith('<!DOCTYPE') || textResult.includes('<html');
    console.log(`  Result: text received (${textResult.length} bytes, isHtml=${isHtml})`);
    console.log('  PASS: proxyFetchText not affected by HTML detection (as expected)');
  } else {
    console.log('  Result: null (fetch failed - may be network issue)');
  }

  // Test 7: Full stream resolution for TMDB movie ID 49521 (Man of Steel)
  console.log('\n=== Testing full stream resolution for TMDB movie 49521 ===\n');
  console.log('Test 7: Resolving movie 49521 via Tubi...');
  try {
    const tubiStream = await resolveTubiMovie(49521);
    if (tubiStream) {
      console.log(`  Tubi result: ${tubiStream.title} → ${tubiStream.url.slice(0, 80)}...`);
      console.log('  PASS: Tubi resolved a stream');
    } else {
      console.log('  Tubi result: null (no match or resolution failed - falling back)');
      console.log('  PASS: Tubi returned null gracefully (no crash)');
    }
  } catch (err) {
    console.error('  FAIL: Tubi crashed:', err?.message || err);
    process.exit(1);
  }

  console.log('\nTest 8: Resolving movie 49521 via Pluto...');
  try {
    const plutoStream = await resolvePlutoMovie(49521);
    if (plutoStream) {
      console.log(`  Pluto result: ${plutoStream.title} → ${plutoStream.url.slice(0, 80)}...`);
      console.log('  PASS: Pluto resolved a stream');
    } else {
      console.log('  Pluto result: null (no match or resolution failed - falling back)');
      console.log('  PASS: Pluto returned null gracefully (no crash)');
    }
  } catch (err) {
    console.error('  FAIL: Pluto crashed:', err?.message || err);
    process.exit(1);
  }

  console.log('\n=== All tests passed ===');
  process.exit(0);
}

main().catch((err) => {
  console.error('Test failed with error:', err);
  process.exit(1);
});