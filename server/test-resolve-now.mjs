// Quick test of the videasySourceService resolver
import { resolveVideasySources, pickBestHls } from './src/services/videasySourceService.ts';

(async () => {
  try {
    console.log('[1] Resolving movie 550...');
    const r = await resolveVideasySources({ mediaType: 'movie', tmdbId: 550 });
    console.log('[1] SOURCES:', JSON.stringify(r.sources, null, 2));
    const best = pickBestHls(r.sources);
    console.log('[1] BEST:', JSON.stringify(best));
  } catch (e) {
    console.log('[1] ERROR:', e.message);
  }

  try {
    console.log('[2] Resolving TV 1396 S1E1 (Breaking Bad)...');
    const r = await resolveVideasySources({ mediaType: 'tv', tmdbId: 1396, season: 1, episode: 1 });
    console.log('[2] SOURCES:', JSON.stringify(r.sources, null, 2));
    const best = pickBestHls(r.sources);
    console.log('[2] BEST:', JSON.stringify(best));
  } catch (e) {
    console.log('[2] ERROR:', e.message);
  }

  process.exit(0);
})();

